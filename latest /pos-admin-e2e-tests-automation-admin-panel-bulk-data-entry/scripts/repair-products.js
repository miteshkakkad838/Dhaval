// scripts/repair-products.js
//
// Bring the QA catalogue up to the planned 5000 variants, and rebuild the state
// file from WHAT THE APP HOLDS rather than from POST outcomes.
//
// WHY THIS EXISTS
// seed-products.js recorded a variant as created whenever the POST returned 200
// without a matching `"errors":{…}` body. This app returns 200 with a
// re-rendered page on failure too, so failed posts were recorded as successes:
// of 4711 variants the state claimed, only ~2702 existed. Two causes —
//   1. success was judged from the response instead of from a read-back, and
//   2. posting 4 variants at a time to the same master product silently dropped
//      roughly half of them. Run 1, which was serial, is complete.
// So this script posts SERIALLY and never believes a POST: after each master
// product it re-reads the real UPCs and retries whatever is still missing.
//
// Truth sources, per master product:
//   approved -> POST /admin/fetch-products      {master_product_id, per_page, page}
//   pending  -> GET  /admin/fetch-draft-products?search_text=<master name>&…
// Union of the two is what genuinely exists.
//
// Usage:
//   node scripts/repair-products.js --audit            report the real gap, write nothing
//   node scripts/repair-products.js                    repair until the gap is zero
//   node scripts/repair-products.js --passes=3         cap the convergence loop
//   node scripts/repair-products.js --no-approve       leave everything pending

const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');
const { buildCatalogue } = require('./product-data');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=')[1] : d;
};
const AUDIT = process.argv.includes('--audit');
const NO_APPROVE = process.argv.includes('--no-approve');
const PASSES = parseInt(arg('passes', '3'), 10);
const TOTAL = parseInt(arg('total', '5000'), 10);
const APPROVE_BATCH = parseInt(arg('approve-batch', '100'), 10);
const REPORT_DIR = path.resolve(ROOT, 'reports');
const STATE_FILE = path.join(REPORT_DIR, 'product-seed-state.json');

const log = (...a) => console.log(...a);
const ATTR_TAX = { id: 8, name: 'Apparel Tax' };

// ─── session ──────────────────────────────────────────────────────────────────

async function freshSession(browser) {
  const ctx = await browser.newContext({
    baseURL: process.env.BASE_URL || 'https://posqa.artisanscloud.com.my',
    viewport: { width: 1500, height: 1000 },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(r, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
  }
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await page.fill('[name="username"]', process.env.POS_USERNAME);
  await page.fill('[name="password"]', process.env.POS_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard', { timeout: 180000, waitUntil: 'commit' });
  await page.goto('/admin/master-products/create', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const xsrf = await ctx.cookies().then((cs) => {
    const c = cs.find((x) => /XSRF-TOKEN/i.test(x.name));
    return c ? decodeURIComponent(c.value) : null;
  });
  return { ctx, page, xsrf };
}

/** A session that re-logs-in when the server stops returning JSON. */
class Session {
  constructor(browser) { this.browser = browser; }
  async start() { Object.assign(this, await freshSession(this.browser)); return this; }
  async renew() {
    log('   (session renewed)');
    await this.ctx.close().catch(() => {});
    Object.assign(this, await freshSession(this.browser));
  }
  headers(json = true) {
    return {
      ...(json ? { 'content-type': 'application/json' } : {}),
      'x-requested-with': 'XMLHttpRequest',
      ...(this.xsrf ? { 'x-xsrf-token': this.xsrf } : {}),
    };
  }
  /** GET returning parsed JSON, renewing the session once if it comes back non-JSON. */
  async getJson(url, retry = true) {
    const res = await this.page.request.get(url, { headers: this.headers(false), timeout: 120000 })
      .catch(() => null);
    if (res) {
      const t = await res.text().catch(() => '');
      try { return JSON.parse(t); } catch { /* fall through */ }
    }
    if (!retry) return null;
    await this.renew();
    return this.getJson(url, false);
  }
  async postJson(url, data, retry = true) {
    const res = await this.page.request.post(url, { data, headers: this.headers(), timeout: 120000 })
      .catch(() => null);
    if (res) {
      const t = await res.text().catch(() => '');
      try { return JSON.parse(t); } catch { /* fall through */ }
    }
    if (!retry) return null;
    await this.renew();
    return this.postJson(url, data, false);
  }
  /** A write. Returns the raw status/body — the CALLER must verify by reading back. */
  async write(url, data) {
    const res = await this.page.request.post(url, { data, headers: this.headers(), timeout: 180000 })
      .catch((e) => ({ _err: e.message }));
    if (res._err) return { status: 0, body: res._err };
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    return { status: res.status(), body };
  }
}

// ─── truth reads ──────────────────────────────────────────────────────────────

/** Approved variant UPCs of one master product. */
async function approvedUpcs(s, mpId) {
  const out = new Set();
  for (let p = 1; p <= 60; p += 1) {
    const j = await s.postJson('/admin/fetch-products', {
      per_page: 100, page: p, sort_direction: 'desc', sort_by: null, search_text: null,
      status: 'active', batch: 'all', product_sync_type_id: 1, date_range: null,
      product_type_id: null, category_ids: null, brand_ids: null, department_ids: null,
      color_ids: null, size_ids: null, master_product_id: mpId, article_numbers: null,
      tag_ids: null, style_ids: null, export_columns: null, all_product_selected: false,
    });
    const rows = (j && j.data) || [];
    for (const r of rows) if (r.upc) out.add(String(r.upc));
    if (rows.length < 100) break;
  }
  return out;
}

/** Pending variant UPCs whose name starts with this master product's name. */
async function pendingUpcsFor(s, mpName) {
  const out = new Set();
  for (let p = 1; p <= 60; p += 1) {
    const j = await s.getJson(
      `/admin/fetch-draft-products?per_page=100&page=${p}&sort_direction=desc`
      + `&search_text=${encodeURIComponent(mpName)}`);
    const rows = (j && j.data) || [];
    for (const r of rows) if (r.upc) out.add(String(r.upc));
    if (rows.length < 100) break;
  }
  return out;
}

/** Every pending id in the queue. */
async function allPendingIds(s) {
  const out = [];
  for (let p = 1; p <= 400; p += 1) {
    const j = await s.getJson(`/admin/fetch-draft-products?per_page=100&page=${p}&sort_direction=desc`);
    const rows = (j && j.data) || [];
    if (!rows.length) break;
    out.push(...rows.map((r) => r.id));
    if (rows.length < 100) break;
  }
  return out;
}

async function findMasterProducts(s, term) {
  const j = await s.postJson('/admin/fetch-master-products', {
    per_page: 100, page: 1, sort_direction: 'desc', sort_by: null, search_text: term,
    date_range: null, category_ids: null, article_numbers: null, template_id: null,
    all_master_product_selected: false, status: 'active',
  });
  return ((j && j.data) || []).map((r) => ({ id: r.id, name: r.name }));
}

// ─── payloads ─────────────────────────────────────────────────────────────────

const mpPayload = (m) => ({
  _method: 'post', name: m.name, description: '', code: null,
  vendor_id: m.vendorId, department_id: m.departmentId,
  unit_of_measure_id: m.uomId, brand_id: m.brandId,
  category_ids: [m.categoryId], categories: [{ id: m.categoryId, name: m.categoryName }],
  article_number: null, type_id: 1,
  has_batch: false, batch_details: [], images: [], uploaded_images: [], videos: [],
  thumbnail: null, thumbnail_url: null, uploaded_videos: [],
  is_non_inventory: false, is_non_selling_item: false, sell_item_via_derivative: false,
  allow_sales_in_base_uom: true, allow_unit_sale_from_box: false, watchEnabled: false,
  custom_field_values: [], attached_templates: [], original_created_at: null,
  variant_template_id: m.template.id,
  warranty_month: null, is_warranty: false, is_own_warranty: false, extended_warranties: [],
  tax_category_ids: [ATTR_TAX.id], tax_categories: [ATTR_TAX],
  inclusive_tax_category_ids: [], inclusive_tax_categories: [],
  tevin_hs_code_id: null, derivative_tiers: [],
});

const vPayload = (m, v) => ({
  _method: 'post', id: null,
  name: `${m.name}  ${v.values.map((x) => x.selected_value).join(' ')}`,
  code: null, description: null, upc: v.upc,
  verification_qr_code: null, ean: null, hsn: null, custom_sku: null, manufacturer_sku: null,
  original_created_at: null, width: 0, height: 0, weight: 0, length: 0,
  retail_price: v.retailPrice,
  franchise_price_1: 0, franchise_price_2: 0, franchise_price_3: 0,
  wholesale_price: 0, company_or_tender_price: 0, branch_price: 0, staff_price: 0,
  original_capital_price: 0, capital_price: 0, minimum_price: 0, purchase_cost: 0, online_price: 0,
  is_temporarily_unavailable: false, is_available_in_pos: true, is_available_in_ecommerce: false,
  thumbnail: null, thumbnail_url: null, images: [], uploaded_images: [], ordered_image_ids: [],
  videos: [], uploaded_videos: [], tiers: [], boxes: [],
  product_variant_values: v.values.map((x) => ({ id: x.id, selected_value: x.selected_value, is_required: true })),
  sale_channels: [], sale_channel_ids: [],
  related_products: [], related_product_ids: [],
  tags: [], tag_ids: v.tagIds,
  assembly_child_products: [{ child_product_id: null, units: null }],
});

// ─── main ─────────────────────────────────────────────────────────────────────

(async () => {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const s = await new Session(browser).start();

  // reference data + the plan
  const res = await s.page.request.get('/admin/master-products/create');
  const html = await res.text();
  const pm = html.match(/<script data-page="app" type="application\/json">([\s\S]*?)<\/script>/);
  const props = JSON.parse(pm[1]).props;
  const ref = {
    variantTemplates: props.variantTemplates, brands: props.brands, categories: props.categories,
    departments: props.departments, vendors: props.vendors, unitOfMeasures: props.unitOfMeasures,
    tags: props.tags, attributes: props.attributes,
  };
  const cat = buildCatalogue(ref, { total: TOTAL });
  log(`plan: ${cat.masterProducts.length} master products, ${cat.variantTotal} variants`);

  const state = fs.existsSync(STATE_FILE)
    ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    : { masters: {}, variantsDone: {} };
  const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));

  for (let pass = 1; pass <= PASSES; pass += 1) {
    log(`\n═══ pass ${pass} ═══`);
    let created = 0; let stillMissing = 0; let realTotal = 0; let mpMade = 0; let mpFail = 0;
    const started = Date.now();

    for (let n = 0; n < cat.masterProducts.length; n += 1) {
      const m = cat.masterProducts[n];

      // 1. the master product must exist — look first, names are NOT unique
      let mpId = state.masters[m.name];
      if (!mpId) {
        const existing = (await findMasterProducts(s, m.name))
          .filter((x) => x.name === m.name).sort((a, b) => a.id - b.id);
        if (existing.length) mpId = existing[0].id;
        else if (!AUDIT) {
          await s.write('/admin/master-products', mpPayload(m));
          const after = (await findMasterProducts(s, m.name))
            .filter((x) => x.name === m.name).sort((a, b) => a.id - b.id);
          mpId = after.length ? after[0].id : null;
          if (mpId) mpMade += 1; else mpFail += 1;
        }
        if (!mpId) { if (!AUDIT) log(`  ! master "${m.name}" could not be created`); continue; }
        state.masters[m.name] = mpId;
        save();
      }

      // 2. what does this product REALLY hold?
      const [appr, pend] = await Promise.all([approvedUpcs(s, mpId), pendingUpcsFor(s, m.name)]);
      const actual = new Set([...appr, ...pend]);
      state.variantsDone[mpId] = [...actual];        // truth, not POST outcomes
      realTotal += actual.size;

      const missing = m.variants.filter((v) => !actual.has(v.upc));
      if (missing.length && !AUDIT) {
        // SERIAL — concurrency is what lost ~45% of the first attempt
        for (const v of missing) {
          await s.write(`/admin/product-variants/${mpId}/store`, vPayload(m, v));
        }
        // read back and record only what now exists
        const [a2, p2] = await Promise.all([approvedUpcs(s, mpId), pendingUpcsFor(s, m.name)]);
        const now = new Set([...a2, ...p2]);
        state.variantsDone[mpId] = [...now];
        created += Math.max(0, now.size - actual.size);
        stillMissing += m.variants.filter((v) => !now.has(v.upc)).length;
        realTotal += now.size - actual.size;
        save();
      } else {
        stillMissing += missing.length;
      }

      if ((n + 1) % 10 === 0 || n === cat.masterProducts.length - 1) {
        const secs = (Date.now() - started) / 1000;
        const rate = created / Math.max(secs, 1);
        log(`  [${n + 1}/${cat.masterProducts.length}] real=${realTotal} created=${created} `
          + `missing=${stillMissing} mpNew=${mpMade} mpFail=${mpFail}`
          + (rate > 0 ? ` | ${rate.toFixed(2)}/s | ~${Math.round(stillMissing / rate / 60)} min left` : ''));
      }
    }

    log(`pass ${pass}: real=${realTotal} created=${created} stillMissing=${stillMissing}`);

    if (!AUDIT && !NO_APPROVE) {
      log('approving…');
      for (let round = 1; round <= 300; round += 1) {
        const ids = await allPendingIds(s);
        if (!ids.length) { log('  queue empty'); break; }
        log(`  round ${round}: ${ids.length} pending`);
        let any = false;
        for (let i = 0; i < ids.length; i += APPROVE_BATCH) {
          const batch = ids.slice(i, i + APPROVE_BATCH);
          const r = await s.write('/admin/draft-products/approved', { selectedRecords: batch });
          if (r.status >= 200 && r.status < 400) any = true;
        }
        if (!any) { log('  no batch succeeded — stopping'); break; }
        await s.page.waitForTimeout(1500);
      }
    }

    if (AUDIT || stillMissing === 0) break;
  }

  // ─── final reconcile, entirely from the app ─────────────────────────────
  log('\n── final reconcile (read from the app) ──');
  let total = 0;
  const perTemplate = {};
  const shortfall = [];
  for (const m of cat.masterProducts) {
    const id = state.masters[m.name];
    if (!id) { shortfall.push(`${m.name}: no master product`); continue; }
    const n = (state.variantsDone[id] || []).length;
    total += n;
    perTemplate[m.template.name] = (perTemplate[m.template.name] || 0) + n;
    if (n < m.variants.length) shortfall.push(`${m.name}: ${n}/${m.variants.length}`);
  }
  const pendingLeft = (await allPendingIds(s)).length;
  log(`master products : ${Object.keys(state.masters).length}`);
  log(`variants        : ${total} of ${cat.variantTotal} planned`);
  log(`pending approval: ${pendingLeft}`);
  for (const [k, v] of Object.entries(perTemplate)) log(`  ${k.padEnd(22)} ${v}`);
  if (shortfall.length) log(`products short of plan: ${shortfall.length}\n  ` + shortfall.slice(0, 15).join('\n  '));

  // coverage of attribute options, recomputed from what exists
  const have = new Set();
  for (const m of cat.masterProducts) {
    const id = state.masters[m.name];
    const done = new Set(state.variantsDone[id] || []);
    for (const v of m.variants) if (done.has(v.upc)) for (const x of v.values) have.add(`${x.name}|${x.selected_value}`);
  }
  const coverage = {};
  for (const a of ref.attributes) {
    const opts = (a.options || []).map((o) => o.value);
    const missing = opts.filter((o) => !have.has(`${a.name}|${o}`));
    coverage[a.name] = { total: opts.length, used: opts.length - missing.length, missing };
    log(`coverage ${a.name}: ${coverage[a.name].used}/${opts.length}${missing.length ? ` — missing ${missing.length}` : ' complete'}`);
  }

  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('Summary');
  s1.addRow(['Metric', 'Value']); s1.getRow(1).font = { bold: true };
  s1.addRow(['Master products', Object.keys(state.masters).length]);
  s1.addRow(['Variants (verified in app)', total]);
  s1.addRow(['Planned variants', cat.variantTotal]);
  s1.addRow(['Pending approval', pendingLeft]);
  for (const [k, v] of Object.entries(perTemplate)) s1.addRow([`Template: ${k}`, v]);
  for (const [k, v] of Object.entries(coverage)) s1.addRow([`Coverage: ${k}`, `${v.used}/${v.total}`]);
  const s2 = wb.addWorksheet('Shortfall');
  s2.addRow(['Master Product', 'Detail']); s2.getRow(1).font = { bold: true };
  for (const x of shortfall) s2.addRow(x.split(': '));
  [s1, s2].forEach((w) => w.columns.forEach((c) => { c.width = 34; }));
  await wb.xlsx.writeFile(path.join(REPORT_DIR, 'product-repair.xlsx'));

  fs.writeFileSync(path.join(REPORT_DIR, 'product-repair.json'), JSON.stringify(
    { masterProducts: Object.keys(state.masters).length, variants: total, planned: cat.variantTotal,
      pendingLeft, perTemplate, coverage, shortfall }, null, 1));
  save();
  log(`\nsheet: ${path.join(REPORT_DIR, 'product-repair.xlsx')}`);
  await browser.close();
})().catch((e) => { console.error('FAILED: ' + e.stack); process.exit(1); });
