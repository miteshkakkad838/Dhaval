// scripts/assign-categories.js
//
// Give every seeded master product a MEANINGFUL set of categories drawn from the
// 1750-node taxonomy, so the catalogue reads as a real merchandising hierarchy
// instead of one flat category per product.
//
// WHAT IT ASSIGNS
// Each product gets its whole branch, not a random scatter:
//     [ level-1 root, level-2 section, level-3 refinement ]
// plus the original broad category it already had. So a womenswear dress ends up
// in "Womens", "Womens Dresses", "Womens Dresses Silk" and "Women's Apparel" —
// four categories spanning every level of the tree, which is what makes the
// hierarchy visible in product search and reporting.
//
// The branch is chosen from the product's own department family, so the mapping
// is coherent: watches go under Timepieces, trainers under the right footwear
// root, serums under Skincare.
//
// HOW IT WRITES
//   read   GET  /admin/master-products/<id>/edit   (Inertia props carry the record)
//   write  POST /admin/master-products/<id>        with _method=put
// The update must carry EVERY existing value — vendor, department, UOM, brand,
// variant template, tax categories — or saving would blank them. This reads the
// record first and changes only `category_ids` / `categories`.
//
// Serial, and verified by reading the record back. A POST returning 200 is not
// evidence in this app.
//
// Usage:
//   node scripts/assign-categories.js --dry-run     show the mapping, write nothing
//   node scripts/assign-categories.js               apply it
//   node scripts/assign-categories.js --limit=10    first N products only
//   node scripts/assign-categories.js --audit       report how many categories each product has

const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=')[1] : d;
};
const DRY_RUN = process.argv.includes('--dry-run');
const AUDIT = process.argv.includes('--audit');
const LIMIT = parseInt(arg('limit', '0'), 10);
const REPORT_DIR = path.resolve(ROOT, 'reports');
const STATE_FILE = path.join(REPORT_DIR, 'product-seed-state.json');

const log = (...a) => console.log(...a);

// Which taxonomy roots suit which product family. The families come from the
// product catalogue built in scripts/product-data.js; the roots are the level-1
// categories seeded by scripts/category-data.js.
const FAMILY_ROOTS = {
  Womens:      ['Womens', 'Occasion Dressing', 'Knitwear Collection', 'Denim Collection', 'Outerwear Collection'],
  Mens:        ['Mens', 'Tailoring', 'Knitwear Collection', 'Denim Collection', 'Workwear'],
  Kids:        ['Girls', 'Boys', 'Baby'],
  Footwear:    ['Womens Footwear', 'Mens Footwear', 'Kids Footwear'],
  Accessories: ['Small Leather Goods', 'Hosiery'],
  Bags:        ['Handbags', 'Travel Luggage', 'Small Leather Goods'],
  Jewellery:   ['Fine Jewellery', 'Fashion Jewellery'],
  Watches:     ['Timepieces'],
  Beauty:      ['Skincare', 'Colour Cosmetics', 'Fragrance Collections', 'Haircare'],
  Sports:      ['Activewear', 'Running Gear', 'Yoga & Wellness', 'Sports Equipment', 'Outdoor'],
  Home:        ['Home Textiles', 'Bedding & Linen', 'Bath Collection', 'Kitchen & Dining', 'Living & Decor'],
  Seasonal:    ['Seasonal Festive'],
};

/** Deterministic, so a re-run assigns the same branches. */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

async function freshSession(browser) {
  const ctx = await browser.newContext({
    baseURL: process.env.BASE_URL || 'https://posqa.artisanscloud.com.my',
    viewport: { width: 1500, height: 1000 },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(150000);
  for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(r, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
  }
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await page.fill('[name="username"]', process.env.POS_USERNAME);
  await page.fill('[name="password"]', process.env.POS_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard', { timeout: 180000, waitUntil: 'commit' });
  const xsrf = await ctx.cookies().then((cs) => {
    const c = cs.find((x) => /XSRF-TOKEN/i.test(x.name));
    return c ? decodeURIComponent(c.value) : null;
  });
  return { ctx, page, xsrf };
}

class Session {
  constructor(browser) { this.browser = browser; }
  async start() { Object.assign(this, await freshSession(this.browser)); return this; }
  async renew() {
    log('   (session renewed)');
    await this.ctx.close().catch(() => {});
    Object.assign(this, await freshSession(this.browser));
  }
  headers() {
    return {
      'content-type': 'application/json',
      'x-requested-with': 'XMLHttpRequest',
      ...(this.xsrf ? { 'x-xsrf-token': this.xsrf } : {}),
    };
  }
  /** Inertia props of a page, renewing the session if the reply is not a page. */
  async props(url, retry = true) {
    const res = await this.page.request.get(url, { timeout: 150000 }).catch(() => null);
    if (res) {
      const html = await res.text().catch(() => '');
      const m = html.match(/<script data-page="app" type="application\/json">([\s\S]*?)<\/script>/);
      if (m) { try { return JSON.parse(m[1]).props; } catch { /* fall through */ } }
    }
    if (!retry) return null;
    await this.renew();
    return this.props(url, false);
  }
  async categoryTree(retry = true) {
    const res = await this.page.request.get('/admin/fetch-categories',
      { headers: this.headers(), timeout: 150000 }).catch(() => null);
    if (res) {
      const t = await res.text().catch(() => '');
      try {
        const j = JSON.parse(t);
        const flat = [];
        const walk = (nodes, level, parentId) => {
          for (const n of nodes || []) {
            flat.push({ id: n.id, name: n.name, level, parentId: n.parent_category_id ?? parentId });
            walk(n.children, level + 1, n.id);
          }
        };
        walk(j.data, 1, null);
        return flat;
      } catch { /* fall through */ }
    }
    if (!retry) return null;
    await this.renew();
    return this.categoryTree(false);
  }
  async put(url, data) {
    const res = await this.page.request.post(url, { data, headers: this.headers(), timeout: 180000 })
      .catch((e) => ({ _err: e.message }));
    if (res._err) return { status: 0, note: res._err };
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    return { status: res.status(), body: body.slice(0, 300) };
  }
}

(async () => {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) throw new Error('no product-seed-state.json — seed the products first');
  const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));

  const browser = await chromium.launch();
  const s = await new Session(browser).start();

  // ─── the taxonomy, and an index of branches by root ──────────────────────
  const tree = await s.categoryTree();
  if (!tree) throw new Error('could not read the category tree');
  const byId = new Map(tree.map((c) => [c.id, c]));
  const childrenOf = (id) => tree.filter((c) => c.parentId === id);
  // Resolve a name to the SHALLOWEST node that carries it, and prefer one that
  // actually has children. "Handbags" exists twice: as a pre-existing level-2
  // leaf under Bags & Accessories, and as the seeded root — which was skipped
  // precisely because the name was taken. Taking the first match gave a
  // childless node and collapsed those products to a single category.
  const byName = new Map();
  for (const c of tree) {
    const prev = byName.get(c.name);
    if (!prev) { byName.set(c.name, c); continue; }
    const better = (a, b) => {
      const ak = childrenOf(a.id).length > 0;
      const bk = childrenOf(b.id).length > 0;
      if (ak !== bk) return ak ? a : b;        // one has children, take it
      return a.level <= b.level ? a : b;        // else the shallower one
    };
    byName.set(c.name, better(prev, c));
  }
  log(`category tree: ${tree.length} nodes`);

  /** Every [L1, L2, L3] branch under a named root (falls back to shorter paths). */
  const branchesUnder = (rootName) => {
    const root = byName.get(rootName);
    if (!root) return [];
    const out = [];
    const l2s = childrenOf(root.id);
    if (!l2s.length) return [[root]];
    for (const l2 of l2s) {
      const l3s = childrenOf(l2.id);
      if (l3s.length) for (const l3 of l3s) out.push([root, l2, l3]);
      else out.push([root, l2]);
    }
    return out;
  };

  const branchCache = new Map();
  const getBranches = (rootName) => {
    if (!branchCache.has(rootName)) branchCache.set(rootName, branchesUnder(rootName));
    return branchCache.get(rootName);
  };

  // ─── the product catalogue, for each product's family ────────────────────
  const { buildCatalogue } = require('./product-data');
  const refProps = await s.props('/admin/master-products/create');
  const ref = {
    variantTemplates: refProps.variantTemplates, brands: refProps.brands, categories: refProps.categories,
    departments: refProps.departments, vendors: refProps.vendors, unitOfMeasures: refProps.unitOfMeasures,
    tags: refProps.tags, attributes: refProps.attributes,
  };
  const cat = buildCatalogue(ref, { total: 5000 });
  const familyOf = new Map(cat.masterProducts.map((m) => [m.name, m.family]));

  const rand = rng(20260925);
  const deptOf = new Map(cat.masterProducts.map((m) => [m.name, m.departmentName]));

  // Materials and fits that appear as level-3 refinements, so a product whose
  // name already states one lands on the matching leaf.
  const MATERIAL_WORDS = ['Cotton', 'Linen', 'Silk', 'Cashmere', 'Wool', 'Denim', 'Leather', 'Velvet', 'Jersey', 'Satin'];
  // For ranges where a fabric refinement makes no sense (a serum is not "Linen"),
  // prefer the commercial tiers instead.
  const NON_APPAREL = new Set(['Beauty', 'Watches', 'Jewellery', 'Home', 'Seasonal']);
  const TIER_WORDS = ['Essentials', 'Premium', 'Designer', 'Sustainable', 'Limited Edition',
    'Everyday', 'Formal', 'Evening', 'Resort', 'Weekend', 'Party'];

  const tokens = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  /** How well a candidate name matches the words in a product's noun. */
  const score = (candidate, words) => {
    const c = candidate.toLowerCase();
    let n = 0;
    for (const w of words) if (c.includes(w)) n += w.length;   // longer matches count for more
    return n;
  };

  const entries = Object.entries(state.masters);
  const plan = (LIMIT ? entries.slice(0, LIMIT) : entries).map(([name, id]) => {
    const family = familyOf.get(name) || 'Womens';
    const dept = deptOf.get(name) || '';
    // The product noun sits between the brand and the trailing template tag:
    //   "Gucci Ballet Flats Color-0001" -> "Ballet Flats"
    const noun = name.replace(/\s+\w*-\d{4}$/, '').split(' ').slice(1).join(' ');
    const words = tokens(noun);

    // 1. root — respect the gender in the department where the family is split
    let roots = FAMILY_ROOTS[family] || FAMILY_ROOTS.Womens;
    const gender = /^Womens|Women/.test(dept) ? 'Womens' : /^Mens|Men/.test(dept) ? 'Mens'
      : /^Kids|Girls|Boys|Baby/.test(dept) ? 'Kids' : null;
    if (gender) {
      const gendered = roots.filter((r) => r.startsWith(gender)
        || (gender === 'Kids' && /^(Girls|Boys|Baby|Kids)/.test(r)));
      if (gendered.length) roots = gendered;
    }
    // prefer the root whose own name echoes the product noun (Handbags for a tote).
    // Material words are excluded here on purpose: otherwise a "Leather Tote" is
    // dragged into "Small Leather Goods" by the word "Leather" rather than by
    // being a bag.
    const rootWords = words.filter((w) => !MATERIAL_WORDS.some((m) => m.toLowerCase() === w));
    // only roots that really branch — a childless one yields a single category
    const usable = roots.filter((r) => getBranches(r).some((b) => b.length > 1));
    const candidates = usable.length ? usable : roots;
    const rootName = candidates.slice().sort((a, b) => score(b, rootWords) - score(a, rootWords))[0];

    // 2. branch — the level-2 that best matches the noun, not a random one
    const branches = getBranches(rootName);
    if (!branches.length) return { name, id, family, rootName, branch: [] };
    const bestL2 = Math.max(...branches.map((b) => score(b[1] ? b[1].name : b[0].name, words)));
    let pool = branches.filter((b) => score(b[1] ? b[1].name : b[0].name, words) === bestL2);

    // 3. leaf — a material the product actually names, else a commercial tier
    const named = MATERIAL_WORDS.find((m) => new RegExp(m, 'i').test(noun));
    const pick = (list) => list[Math.floor(rand() * list.length) % list.length];
    let branch;
    if (named) {
      const m = pool.filter((b) => b[2] && b[2].name.endsWith(named));
      branch = m.length ? pick(m) : pick(pool);
    } else if (NON_APPAREL.has(family)) {
      // A fabric leaf is meaningless for a watch or a serum. Take a commercial
      // tier leaf if the taxonomy has one; otherwise stop at level 2 rather than
      // file the product under "Fine Jewellery Rings Cashmere".
      const t = pool.filter((b) => b[2] && TIER_WORDS.some((w) => b[2].name.endsWith(w)));
      branch = t.length ? pick(t) : pick(pool).slice(0, 2);
    } else {
      branch = pick(pool);
    }
    return { name, id, family, rootName, branch };
  });

  const noBranch = plan.filter((p) => !p.branch.length);
  log(`\nplanned: ${plan.length} master products`);
  log(`  families: ${JSON.stringify([...new Set(plan.map((p) => p.family))])}`);
  if (noBranch.length) log(`  ! ${noBranch.length} products found no branch (root missing from the tree)`);

  if (DRY_RUN) {
    log('\n--dry-run. First eight assignments:');
    for (const p of plan.slice(0, 14)) {
      log(`  ${p.name.slice(0, 44).padEnd(46)} [${p.family}] -> ${p.branch.map((b) => b.name).join(' › ')}`);
    }
    const depths = plan.map((p) => p.branch.length);
    log(`\nbranch depth spread: 3-level ${depths.filter((d) => d === 3).length}, `
      + `2-level ${depths.filter((d) => d === 2).length}, 1-level ${depths.filter((d) => d === 1).length}`);
    await browser.close();
    return;
  }

  // ─── audit: how many categories does each product carry right now? ───────
  if (AUDIT) {
    const counts = {};
    let checked = 0;
    for (const p of plan) {
      const props = await s.props(`/admin/master-products/${p.id}/edit`);
      const rec = props && props.masterProduct;
      const n = rec ? (rec.categories || []).length : -1;
      counts[n] = (counts[n] || 0) + 1;
      checked += 1;
      if (checked % 25 === 0) log(`  audited ${checked}/${plan.length}`);
    }
    log(`\ncategories per product: ${JSON.stringify(counts)}`);
    await browser.close();
    return;
  }

  // ─── apply, serially, verifying each one by reading it back ──────────────
  const stats = { updated: 0, unchanged: 0, failed: 0 };
  const rows = [];
  const started = Date.now();

  for (let i = 0; i < plan.length; i += 1) {
    const p = plan[i];
    const props = await s.props(`/admin/master-products/${p.id}/edit`);
    const rec = props && props.masterProduct;
    if (!rec) { stats.failed += 1; log(`  ! ${p.id} could not be read`); continue; }

    const existing = (rec.categories || []).map((c) => ({ id: c.id, name: c.name }));
    const wanted = [...existing];
    for (const b of p.branch) if (!wanted.some((c) => c.id === b.id)) wanted.push({ id: b.id, name: b.name });

    if (wanted.length === existing.length) { stats.unchanged += 1; continue; }

    // Carry EVERY existing value through; only the categories change.
    const payload = {
      _method: 'put',
      name: rec.name, description: rec.description || '', code: rec.code,
      vendor_id: rec.vendor_id, department_id: rec.department_id,
      unit_of_measure_id: rec.unit_of_measure_id, brand_id: rec.brand_id,
      category_ids: wanted.map((c) => c.id), categories: wanted,
      article_number: rec.article_number, type_id: rec.type_id,
      has_batch: !!rec.has_batch, batch_details: [],
      images: [], uploaded_images: rec.uploaded_images || [], videos: [],
      thumbnail: null, thumbnail_url: rec.thumbnail_url || '', uploaded_videos: rec.uploaded_videos || [],
      is_non_inventory: !!rec.is_non_inventory, is_non_selling_item: !!rec.is_non_selling_item,
      sell_item_via_derivative: !!rec.sell_item_via_derivative,
      allow_sales_in_base_uom: !!rec.allow_sales_in_base_uom,
      allow_unit_sale_from_box: !!rec.allow_unit_sale_from_box,
      watchEnabled: false,
      custom_field_values: rec.custom_field_values || [], attached_templates: [],
      original_created_at: rec.original_created_at || null,
      variant_template_id: rec.variant_template_id,
      warranty_month: rec.warranty_month, is_warranty: rec.is_warranty ? 1 : 0,
      is_own_warranty: rec.is_own_warranty ? 1 : 0, extended_warranties: rec.extended_warranties || [],
      tax_category_ids: (rec.tax_categories || []).map((t) => t.id),
      tax_categories: rec.tax_categories || [],
      inclusive_tax_category_ids: (rec.inclusive_tax_categories || []).map((t) => t.id),
      inclusive_tax_categories: rec.inclusive_tax_categories || [],
      tevin_hs_code_id: rec.tevin_hs_code_id || null,
      derivative_tiers: rec.derivative_tiers || [],
    };
    await s.put(`/admin/master-products/${p.id}`, payload);

    // verify from the record, not from the response
    const after = await s.props(`/admin/master-products/${p.id}/edit`);
    const got = ((after && after.masterProduct && after.masterProduct.categories) || []).map((c) => c.name);
    const ok = p.branch.every((b) => got.includes(b.name));
    if (ok) stats.updated += 1; else { stats.failed += 1; log(`  ! ${p.id} "${p.name.slice(0, 36)}" did not take the branch (has ${got.length})`); }
    rows.push({ id: p.id, name: p.name, family: p.family, assigned: got });

    if ((i + 1) % 20 === 0 || i === plan.length - 1) {
      const secs = (Date.now() - started) / 1000;
      const rate = (i + 1) / Math.max(secs, 1);
      log(`  [${i + 1}/${plan.length}] updated=${stats.updated} unchanged=${stats.unchanged} failed=${stats.failed}`
        + ` | ${rate.toFixed(2)}/s | ~${Math.round((plan.length - i - 1) / Math.max(rate, 0.01) / 60)} min left`);
    }
  }

  log(`\n── result ──`);
  log(`updated ${stats.updated}, already had them ${stats.unchanged}, failed ${stats.failed}`);
  const spread = {};
  for (const r of rows) spread[r.assigned.length] = (spread[r.assigned.length] || 0) + 1;
  log(`categories per product now: ${JSON.stringify(spread)}`);
  const distinct = new Set(rows.flatMap((r) => r.assigned));
  log(`distinct categories in use: ${distinct.size}`);

  const wb = new ExcelJS.Workbook();
  const sh = wb.addWorksheet('Product Categories');
  sh.addRow(['Master Product Id', 'Name', 'Family', 'Category Count', 'Categories']);
  sh.getRow(1).font = { bold: true };
  for (const r of rows) sh.addRow([r.id, r.name, r.family, r.assigned.length, r.assigned.join(' | ')]);
  sh.columns.forEach((c) => { c.width = 30; });
  const xlsx = path.join(REPORT_DIR, 'product-categories.xlsx');
  await wb.xlsx.writeFile(xlsx);
  log(`\nsheet: ${xlsx}`);

  fs.writeFileSync(path.join(REPORT_DIR, 'product-categories.json'),
    JSON.stringify({ stats, spread, distinct: distinct.size, rows: rows.slice(0, 40) }, null, 1));
  await browser.close();
})().catch((e) => { console.error('FAILED: ' + e.stack); process.exit(1); });
