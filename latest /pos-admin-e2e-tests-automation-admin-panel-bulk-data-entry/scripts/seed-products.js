// scripts/seed-products.js
//
// Seed master products and ~5000 product variants into QA, then take them
// through the approval queue.
//
// Usage:
//   node scripts/seed-products.js --dry-run        plan only, write nothing
//   node scripts/seed-products.js                  create everything
//   node scripts/seed-products.js --limit=50       first N master products only
//   node scripts/seed-products.js --approve-only   just drain the approval queue
//   node scripts/seed-products.js --verify-only    reconcile and report
//   node scripts/seed-products.js --no-approve     create but leave pending
//
// HOW IT WRITES
// There is no bulk import for variants and the create form takes ~8 s, so 5000
// through the UI would run for days. This posts to the SAME endpoints the forms
// post to, through a real logged-in browser context:
//     POST /admin/master-products                       (master product)
//     POST /admin/product-variants/<mpId>/store          (one variant)
//     POST /admin/draft-products/approved                {selectedRecords:[ids]}
// The tests in tests/admin/*.spec.js drive the real UI.
//
// THE APPROVAL QUEUE IS NOT OPTIONAL. Every new variant lands in Products
// Pending Approval (/admin/draft-products) and does NOT appear under Manage
// Variants until approved. This script therefore creates, then approves in
// batches, then reconciles.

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
const DRY_RUN = process.argv.includes('--dry-run');
const VERIFY_ONLY = process.argv.includes('--verify-only');
const APPROVE_ONLY = process.argv.includes('--approve-only');
const NO_APPROVE = process.argv.includes('--no-approve');
const LIMIT = parseInt(arg('limit', '0'), 10);
const TOTAL = parseInt(arg('total', '5000'), 10);
const APPROVE_BATCH = parseInt(arg('approve-batch', '100'), 10);
const CONCURRENCY = parseInt(arg('concurrency', '4'), 10);
const REPORT_DIR = path.resolve(ROOT, 'reports');
const STATE_FILE = path.join(REPORT_DIR, 'product-seed-state.json');

const log = (...a) => console.log(...a);

// ─── session ──────────────────────────────────────────────────────────────────

async function login(ctx) {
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
  await page.waitForURL('**/admin/dashboard', { timeout: 90000 });
  // The first POST straight after login does not stick, so warm the session.
  await page.goto('/admin/master-products/create', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  return page;
}

/** The reference data the create page carries in its Inertia props. */
async function readReference(page) {
  const res = await page.request.get('/admin/master-products/create');
  const html = await res.text();
  const m = html.match(/<script data-page="app" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`could not read the create page props (status ${res.status()})`);
  const p = JSON.parse(m[1]).props;
  return {
    variantTemplates: p.variantTemplates, brands: p.brands, categories: p.categories,
    departments: p.departments, vendors: p.vendors, unitOfMeasures: p.unitOfMeasures,
    tags: p.tags, attributes: p.attributes, types: p.types, taxCategories: p.taxCategories,
  };
}

function makeSender(page, xsrf) {
  return async (url, data) => {
    // NEVER send `x-inertia` — Inertia answers 409 (asset-version conflict) even
    // when the record IS created, which makes the status meaningless.
    const res = await page.request.post(url, {
      data,
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'XMLHttpRequest',
        ...(xsrf ? { 'x-xsrf-token': xsrf } : {}),
      },
      timeout: 120000,
    }).catch((e) => ({ _err: e.message }));
    if (res._err) return { ok: false, outcome: 'error', detail: res._err };
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    const status = res.status();
    // A validation failure comes back as JSON with an `errors` object, or as the
    // re-rendered page carrying the messages; a success is a redirect/200 page.
    const errs = [];
    const em = body.match(/"errors":\{([^}]{0,600})\}/);
    if (em && em[1].trim()) errs.push(em[1].slice(0, 300));
    if (/has already been taken/i.test(body)) return { ok: false, outcome: 'duplicate', detail: 'already taken' };
    if (status >= 400) return { ok: false, outcome: `http-${status}`, detail: errs[0] || body.slice(0, 200) };
    if (errs.length) return { ok: false, outcome: 'validation', detail: errs[0] };
    return { ok: true, outcome: 'ok' };
  };
}

// ─── reads ────────────────────────────────────────────────────────────────────

/**
 * Master products matching a search term, as {id, name}.
 * The XSRF header is NOT optional here: without it this endpoint silently
 * returns the dashboard's sales summary with HTTP 200 instead of the list.
 */
async function findMasterProducts(page, term, xsrf) {
  const res = await page.request.post('/admin/fetch-master-products', {
    data: {
      per_page: 100, page: 1, sort_direction: 'desc', sort_by: null,
      search_text: term, date_range: null, category_ids: null, article_numbers: null,
      template_id: null, all_master_product_selected: false, status: 'active',
    },
    headers: {
      'content-type': 'application/json', 'x-requested-with': 'XMLHttpRequest',
      ...(xsrf ? { 'x-xsrf-token': xsrf } : {}),
    },
    timeout: 120000,
  }).catch(() => null);
  if (!res) return [];
  let j;
  try { j = await res.json(); } catch { return []; }
  const rows = Array.isArray(j.data) ? j.data : [];
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

/** Everything currently sitting in the approval queue, as ids. A GET, not a POST. */
async function pendingIds(page, xsrf) {
  const out = [];
  for (let p = 1; p <= 400; p += 1) {
    const res = await page.request.get(
      `/admin/fetch-draft-products?per_page=100&page=${p}&sort_direction=desc`, {
        headers: { 'x-requested-with': 'XMLHttpRequest', ...(xsrf ? { 'x-xsrf-token': xsrf } : {}) },
        timeout: 120000,
      }).catch(() => null);
    if (!res || res.status() >= 400) break;
    let j;
    try { j = await res.json(); } catch { break; }
    const rows = Array.isArray(j.data) ? j.data : [];
    if (!rows.length) break;
    out.push(...rows.map((r) => r.id));
    if (rows.length < 100) break;
  }
  return out;
}

// ─── main ─────────────────────────────────────────────────────────────────────

(async () => {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    baseURL: process.env.BASE_URL || 'https://posqa.artisanscloud.com.my',
    viewport: { width: 1500, height: 1000 },
  });
  const page = await login(ctx);
  const xsrf = await ctx.cookies().then((cs) => {
    const c = cs.find((x) => /XSRF-TOKEN/i.test(x.name));
    return c ? decodeURIComponent(c.value) : null;
  });
  const post = makeSender(page, xsrf);

  const ref = await readReference(page);
  log(`reference: ${ref.variantTemplates.length} templates, ${ref.brands.length} brands, `
    + `${ref.departments.length} departments, ${ref.unitOfMeasures.length} UOMs, ${ref.tags.length} tags`);
  for (const a of ref.attributes) log(`  attribute ${a.id} ${a.name}: ${(a.options || []).length} options`);

  const cat = buildCatalogue(ref, { total: TOTAL });
  log(`\nplanned: ${cat.masterProducts.length} master products, ${cat.variantTotal} variants`);
  for (const [k, v] of Object.entries(cat.coverage)) {
    log(`  ${k}: ${v.used}/${v.total} option(s) used${v.missing.length ? ` — MISSING ${v.missing.length}` : ''}`);
    if (v.missing.length) throw new Error(`${k} coverage is incomplete; refusing to seed a plan that misses values`);
  }

  const plan = LIMIT ? cat.masterProducts.slice(0, LIMIT) : cat.masterProducts;
  if (DRY_RUN) {
    log('\n--dry-run: nothing written. First five master products:');
    for (const m of plan.slice(0, 5)) {
      log(`  ${m.name} [${m.template.name}] ${m.departmentName} / ${m.uomName} — ${m.variants.length} variants`);
      log(`     e.g. ${JSON.stringify(m.variants[0].values.map((v) => `${v.name}=${v.selected_value}`))} tags=${JSON.stringify(m.variants[0].tagNames)}`);
    }
    await browser.close();
    return;
  }

  const state = fs.existsSync(STATE_FILE)
    ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    : { masters: {}, variantsDone: {}, stats: {} };
  const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));

  const stats = { mpOk: 0, mpSkip: 0, mpErr: 0, vOk: 0, vAlready: 0, vErr: 0, approved: 0 };
  const duplicates = [];
  const failures = [];

  const mpPayload = (m) => ({
    _method: 'post',
    name: m.name, description: '', code: null,
    vendor_id: m.vendorId, department_id: m.departmentId,
    unit_of_measure_id: m.uomId, brand_id: m.brandId,
    category_ids: [m.categoryId], categories: [{ id: m.categoryId, name: m.categoryName }],
    article_number: null, type_id: 1,
    has_batch: false, batch_details: [],
    images: [], uploaded_images: [], videos: [], thumbnail: null, thumbnail_url: null, uploaded_videos: [],
    is_non_inventory: false, is_non_selling_item: false, sell_item_via_derivative: false,
    allow_sales_in_base_uom: true, allow_unit_sale_from_box: false, watchEnabled: false,
    custom_field_values: [], attached_templates: [], original_created_at: null,
    variant_template_id: m.template.id,
    warranty_month: null, is_warranty: false, is_own_warranty: false, extended_warranties: [],
    tax_category_ids: [8], tax_categories: [{ id: 8, name: 'Apparel Tax' }],
    inclusive_tax_category_ids: [], inclusive_tax_categories: [],
    tevin_hs_code_id: null, derivative_tiers: [],
  });

  const vPayload = (m, v) => ({
    _method: 'post', id: null,
    name: `${m.name}  ${v.values.map((x) => x.selected_value).join(' ')}`,
    code: null, description: null,
    upc: v.upc,
    verification_qr_code: null, ean: null, hsn: null, custom_sku: null, manufacturer_sku: null,
    original_created_at: null,
    width: 0, height: 0, weight: 0, length: 0,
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

  // ─── 1. create master products and their variants ───────────────────────
  if (!VERIFY_ONLY && !APPROVE_ONLY) {
    const started = Date.now();
    for (let n = 0; n < plan.length; n += 1) {
      const m = plan[n];

      let mpId = state.masters[m.name];
      if (!mpId) {
        // MASTER PRODUCT NAMES ARE NOT UNIQUE — the app accepts a second product
        // with the same name without complaint. So always look first and reuse
        // what is there; creating blind turns any interrupted run into duplicates.
        const existing = (await findMasterProducts(page, m.name, xsrf))
          .filter((x) => x.name === m.name)
          .sort((a, b) => a.id - b.id);
        if (existing.length) {
          mpId = existing[0].id;
          if (existing.length > 1) {
            log(`  ~ "${m.name}" exists ${existing.length}x (ids ${existing.map((e) => e.id).join(', ')}) — using ${mpId}`);
            duplicates.push({ name: m.name, ids: existing.map((e) => e.id), keep: mpId });
          }
          stats.mpSkip += 1;
        } else {
          const r = await post('/admin/master-products', mpPayload(m));
          if (!r.ok) {
            stats.mpErr += 1;
            failures.push({ kind: 'master', name: m.name, ...r });
            log(`  ! master "${m.name}": ${r.outcome} ${r.detail || ''}`);
            continue;
          }
          const found = await findMasterProducts(page, m.name, xsrf);
          mpId = (found.find((x) => x.name === m.name) || found[0] || {}).id;
          if (!mpId) {
            stats.mpErr += 1;
            failures.push({ kind: 'master-lookup', name: m.name });
            log(`  ! master "${m.name}" created but could not be found`);
            continue;
          }
          stats.mpOk += 1;
        }
        // Record the id BEFORE any variant work. Saving only every few products
        // meant an interrupt lost the mapping and the next run made a duplicate.
        state.masters[m.name] = mpId;
        save();
      } else {
        stats.mpSkip += 1;
      }

      const done = new Set(state.variantsDone[mpId] || []);
      const todo = m.variants.filter((v) => !done.has(v.upc));
      // A few at a time. UPCs are pre-generated and unique, so concurrent posts
      // cannot collide; CONCURRENCY is kept low because this QA box degrades
      // badly under load and a timeout here costs more than the time saved.
      for (let i = 0; i < todo.length; i += CONCURRENCY) {
        const slice = todo.slice(i, i + CONCURRENCY);
        const results = await Promise.all(slice.map((v) =>
          post(`/admin/product-variants/${mpId}/store`, vPayload(m, v)).then((r) => ({ v, r }))));
        for (const { v, r } of results) {
          if (r.ok) { stats.vOk += 1; done.add(v.upc); }
          else if (r.outcome === 'duplicate') {
            // A UPC that is "already taken" was created by an earlier run — the
            // variant exists, so this is resume noise, not a failure.
            stats.vAlready += 1; done.add(v.upc);
          } else {
            stats.vErr += 1;
            if (failures.length < 60) failures.push({ kind: 'variant', mp: m.name, upc: v.upc, ...r });
            if (stats.vErr <= 8) log(`  ! variant ${v.upc} on "${m.name}": ${r.outcome} ${(r.detail || '').slice(0, 160)}`);
          }
        }
      }
      state.variantsDone[mpId] = [...done];

      if ((n + 1) % 5 === 0 || n === plan.length - 1) {
        save();
        const secs = (Date.now() - started) / 1000;
        const rate = stats.vOk / Math.max(secs, 1);
        const left = cat.variantTotal - stats.vOk;
        log(`  [${n + 1}/${plan.length}] masters ok=${stats.mpOk} skip=${stats.mpSkip} err=${stats.mpErr} | `
          + `variants ok=${stats.vOk} already=${stats.vAlready} err=${stats.vErr} | ${rate.toFixed(2)}/s | ~${Math.round(left / Math.max(rate, 0.01) / 60)} min left`);
      }
    }
    save();
    log(`\ncreation done: ${JSON.stringify(stats)}`);
  }

  // ─── 2. drain the approval queue ────────────────────────────────────────
  if (!VERIFY_ONLY && !NO_APPROVE) {
    log('\napproving…');
    for (let round = 1; round <= 200; round += 1) {
      const ids = await pendingIds(page, xsrf);
      if (!ids.length) { log('  queue empty'); break; }
      log(`  round ${round}: ${ids.length} pending`);
      let any = false;
      for (let i = 0; i < ids.length; i += APPROVE_BATCH) {
        const batch = ids.slice(i, i + APPROVE_BATCH);
        const r = await post('/admin/draft-products/approved', { selectedRecords: batch });
        if (r.ok) { stats.approved += batch.length; any = true; }
        else log(`    ! approve batch of ${batch.length}: ${r.outcome} ${(r.detail || '').slice(0, 140)}`);
      }
      if (!any) { log('  no batch succeeded — stopping'); break; }
      await page.waitForTimeout(2000);
    }
    log(`approved ~${stats.approved}`);
  }

  // ─── 3. reconcile and report ────────────────────────────────────────────
  const mpIds = Object.values(state.masters);
  let variantCount = 0;
  const perTemplate = {};
  for (const m of plan) {
    const id = state.masters[m.name];
    if (!id) continue;
    const n = (state.variantsDone[id] || []).length;
    variantCount += n;
    perTemplate[m.template.name] = (perTemplate[m.template.name] || 0) + n;
  }
  const stillPending = (await pendingIds(page, xsrf)).length;

  log(`\n── result ──`);
  log(`master products created : ${mpIds.length}`);
  log(`variants created        : ${variantCount}`);
  log(`still pending approval  : ${stillPending}`);
  log('per template:');
  for (const [k, v] of Object.entries(perTemplate)) log(`  ${k.padEnd(22)} ${v}`);

  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('Master Products');
  s1.addRow(['Id', 'Name', 'Template', 'Brand', 'Department', 'Category', 'Vendor', 'UOM', 'Variants']);
  s1.getRow(1).font = { bold: true };
  for (const m of plan) {
    const id = state.masters[m.name];
    s1.addRow([id || '(failed)', m.name, m.template.name, m.brandName, m.departmentName,
      m.categoryName, m.vendorName, m.uomName, (state.variantsDone[id] || []).length]);
  }
  const s2 = wb.addWorksheet('Variants');
  s2.addRow(['Master Product', 'Template', 'UPC', 'Colors', 'Sizes', 'Styles', 'Tags', 'Retail Price']);
  s2.getRow(1).font = { bold: true };
  for (const m of plan) {
    for (const v of m.variants) {
      const g = (n) => (v.values.find((x) => x.name === n) || {}).selected_value || '';
      s2.addRow([m.name, m.template.name, v.upc, g('Colors'), g('Sizes'), g('Styles'),
        v.tagNames.join(', '), v.retailPrice]);
    }
  }
  const s3 = wb.addWorksheet('Coverage');
  s3.addRow(['Attribute', 'Options', 'Used', 'Missing']);
  s3.getRow(1).font = { bold: true };
  for (const [k, v] of Object.entries(cat.coverage)) s3.addRow([k, v.total, v.used, v.missing.join(', ')]);
  [s1, s2, s3].forEach((s) => s.columns.forEach((c) => { c.width = 24; }));
  const xlsx = path.join(REPORT_DIR, 'product-seed.xlsx');
  await wb.xlsx.writeFile(xlsx);
  log(`\nsheet: ${xlsx}`);

  fs.writeFileSync(path.join(REPORT_DIR, 'product-seed.json'), JSON.stringify({
    masterProducts: mpIds.length, variants: variantCount, stillPending,
    perTemplate, coverage: cat.coverage, stats, duplicates, failures: failures.slice(0, 60),
  }, null, 1));

  await browser.close();
})().catch((e) => { console.error('FAILED: ' + e.stack); process.exit(1); });
