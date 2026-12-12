// scripts/seed-categories.js
//
// Seed the mixed-depth category taxonomy into QA.
//
// Usage:
//   node scripts/seed-categories.js --dry-run     plan only, write nothing
//   node scripts/seed-categories.js               create everything missing
//   node scripts/seed-categories.js --audit       report the real tree, write nothing
//   node scripts/seed-categories.js --target=500  smaller run
//
// HOW IT WRITES, AND WHY IT NEVER TRUSTS A POST
// The create form posts to `POST /admin/categories`; a child is the same call
// with `parent_category_id` set (the UI reaches it via /categories/create/<id>).
// This app returns HTTP 200 with a re-rendered page on failure as well as on
// success, so a POST's status says nothing. The product seeder judged success
// from the response and over-reported by ~2000 records. Here, after every batch
// the whole tree is re-read from `GET /admin/fetch-categories` — which returns
// it nested in one request — and only what the tree shows is counted.
//
// Posts are SERIAL. Running four at a time against this server silently dropped
// roughly half the product variants; the time saved is not worth it.
//
// Levels are created in order (1, then 2, then 3) because a child needs its
// parent's real id, which only comes from reading the tree back.

const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');
const { buildTaxonomy } = require('./category-data');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=')[1] : d;
};
const DRY_RUN = process.argv.includes('--dry-run');
const AUDIT = process.argv.includes('--audit');
const TARGET = parseInt(arg('target', '1750'), 10);
const REPORT_DIR = path.resolve(ROOT, 'reports');

const log = (...a) => console.log(...a);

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
  // 'commit', not 'load' — the dashboard's operational widgets can take minutes.
  await page.waitForURL('**/admin/dashboard', { timeout: 180000, waitUntil: 'commit' });
  await page.goto('/admin/categories/create', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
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
  /** The whole tree, flattened. Renews the session if the reply is not JSON. */
  async tree(retry = true) {
    const res = await this.page.request.get('/admin/fetch-categories',
      { headers: this.headers(), timeout: 120000 }).catch(() => null);
    if (res) {
      const t = await res.text().catch(() => '');
      try {
        const j = JSON.parse(t);
        const flat = [];
        const walk = (nodes, level, parentId) => {
          for (const n of nodes || []) {
            flat.push({ id: n.id, name: n.name, code: n.code, level, parentId: n.parent_category_id ?? parentId });
            walk(n.children, level + 1, n.id);
          }
        };
        walk(j.data, 1, null);
        return flat;
      } catch { /* fall through */ }
    }
    if (!retry) return null;
    await this.renew();
    return this.tree(false);
  }
  /** A write. The caller MUST verify by reading the tree — the status is not evidence. */
  async create(node, parentId) {
    const data = {
      _method: 'post',
      name: node.name,
      code: node.code,
      description: '',
      status: node.status,
      is_available_in_ecommerce: node.ecommerce,
      is_display_on_menu: false,
      parent_category_id: parentId ?? null,
      square_image: null, square_url: null,
      portrait_images: [], uploadPortraitImageUrls: [],
      landscape_images: [], uploadLandscapeImageUrls: [],
      watchEnabled: false,
      stock_age_threshold: String(node.stockAgeThreshold),
      is_display_on_shop_by_section: false,
      meta_description: null,
    };
    const res = await this.page.request.post('/admin/categories',
      { data, headers: this.headers(), timeout: 180000 }).catch((e) => ({ _err: e.message }));
    if (res._err) return { status: 0, note: res._err };
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    return { status: res.status(), taken: /has already been taken/i.test(body) };
  }
}

(async () => {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const s = await new Session(browser).start();

  let tree = await s.tree();
  if (!tree) throw new Error('could not read the category tree');
  const startCount = tree.length;
  const depthOf = (t) => t.reduce((m, n) => Math.max(m, n.level), 0);
  log(`tree before: ${startCount} categories, deepest level ${depthOf(tree)}`);
  const byLevelNow = {};
  for (const n of tree) byLevelNow[n.level] = (byLevelNow[n.level] || 0) + 1;
  log(`  by level: ${JSON.stringify(byLevelNow)}`);

  const plan = buildTaxonomy({ existingNames: tree.map((n) => n.name), target: TARGET });
  log(`\nplan: ${plan.nodes.length} new categories — by level ${JSON.stringify(plan.byLevel)}`);
  log(`  root shape: ${plan.rootsByDepth[1]} single-level, ${plan.rootsByDepth[2]} two-level, ${plan.rootsByDepth[3]} three-level`);
  if (plan.skipped.length) log(`  ${plan.skipped.length} name(s) skipped as already present`);

  if (AUDIT || DRY_RUN) {
    log('\nwriting nothing. First few of each level:');
    for (const lv of [1, 2, 3]) {
      log(`  L${lv}: ` + plan.nodes.filter((n) => n.level === lv).slice(0, 4).map((n) => n.name).join(' | '));
    }
    await browser.close();
    return;
  }

  // ─── create level by level ──────────────────────────────────────────────
  const idByName = new Map(tree.map((n) => [n.name.toLowerCase(), n.id]));
  const stats = { created: 0, taken: 0, failed: 0 };
  const started = Date.now();

  for (const level of [1, 2, 3]) {
    const wanted = plan.nodes.filter((n) => n.level === level);
    if (!wanted.length) continue;
    log(`\n── level ${level}: ${wanted.length} to create ──`);

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const missing = wanted.filter((n) => !idByName.has(n.name.toLowerCase()));
      if (!missing.length) break;
      if (attempt > 1) log(`  retry pass: ${missing.length} still absent`);

      for (let i = 0; i < missing.length; i += 1) {
        const n = missing[i];
        let parentId = null;
        if (n.parentKey) {
          const parent = plan.nodes.find((x) => x.key === n.parentKey);
          parentId = parent ? idByName.get(parent.name.toLowerCase()) : null;
          if (!parentId) { stats.failed += 1; continue; }   // parent absent; nothing to hang it on
        }
        const r = await s.create(n, parentId);
        if (r.taken) stats.taken += 1;

        // re-read the tree periodically: cheap (one request) and the only
        // trustworthy measure of what exists
        if ((i + 1) % 100 === 0 || i === missing.length - 1) {
          const t2 = await s.tree();
          if (t2) {
            tree = t2;
            idByName.clear();
            for (const x of tree) idByName.set(x.name.toLowerCase(), x.id);
          }
          const real = tree.length - startCount;
          const secs = (Date.now() - started) / 1000;
          const rate = real / Math.max(secs, 1);
          const left = plan.nodes.length - real;
          log(`  L${level} [${i + 1}/${missing.length}] real total=+${real} `
            + `| ${rate.toFixed(2)}/s | ~${Math.round(left / Math.max(rate, 0.01) / 60)} min left`);
        }
      }

      const t3 = await s.tree();
      if (t3) {
        tree = t3;
        idByName.clear();
        for (const x of tree) idByName.set(x.name.toLowerCase(), x.id);
      }
    }

    const present = wanted.filter((n) => idByName.has(n.name.toLowerCase())).length;
    log(`  level ${level}: ${present}/${wanted.length} present in the tree`);
  }

  // ─── final reconcile, read from the app ─────────────────────────────────
  tree = await s.tree();
  const byLevel = {};
  for (const n of tree) byLevel[n.level] = (byLevel[n.level] || 0) + 1;
  const present = new Set(tree.map((n) => n.name.toLowerCase()));
  const absent = plan.nodes.filter((n) => !present.has(n.name.toLowerCase()));

  // how many roots actually end at each depth, measured from the tree
  const childrenOf = new Map();
  for (const n of tree) {
    if (n.parentId) childrenOf.set(n.parentId, (childrenOf.get(n.parentId) || 0) + 1);
  }
  const rootDepth = { 1: 0, 2: 0, 3: 0, more: 0 };
  const byId = new Map(tree.map((n) => [n.id, n]));
  const subtreeDepth = (id) => {
    const kids = tree.filter((x) => x.parentId === id);
    if (!kids.length) return 1;
    return 1 + Math.max(...kids.map((k) => subtreeDepth(k.id)));
  };
  for (const r of tree.filter((n) => !n.parentId)) {
    const d = subtreeDepth(r.id);
    if (d >= 4) rootDepth.more += 1; else rootDepth[d] += 1;
  }

  log('\n── final reconcile (read from the app) ──');
  log(`categories in tree : ${tree.length}  (was ${startCount}, so +${tree.length - startCount})`);
  log(`by level           : ${JSON.stringify(byLevel)}`);
  log(`deepest level      : ${depthOf(tree)}`);
  log(`root branches ending at depth 1/2/3/4+: ${rootDepth[1]}/${rootDepth[2]}/${rootDepth[3]}/${rootDepth.more}`);
  log(`planned but absent : ${absent.length}`);
  if (absent.length) log('  ' + absent.slice(0, 10).map((n) => n.name).join(', '));
  log(`names refused as taken during the run: ${stats.taken}`);

  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('Categories');
  s1.addRow(['Id', 'Level', 'Name', 'Parent Id', 'Parent Name', 'Code']);
  s1.getRow(1).font = { bold: true };
  for (const n of tree) {
    s1.addRow([n.id, n.level, n.name, n.parentId || '', n.parentId ? (byId.get(n.parentId) || {}).name || '' : '', n.code || '']);
  }
  const s2 = wb.addWorksheet('Summary');
  s2.addRow(['Metric', 'Value']); s2.getRow(1).font = { bold: true };
  s2.addRow(['Categories before', startCount]);
  s2.addRow(['Categories after', tree.length]);
  s2.addRow(['Added', tree.length - startCount]);
  for (const [k, v] of Object.entries(byLevel)) s2.addRow([`Level ${k}`, v]);
  s2.addRow(['Roots ending at depth 1', rootDepth[1]]);
  s2.addRow(['Roots ending at depth 2', rootDepth[2]]);
  s2.addRow(['Roots ending at depth 3', rootDepth[3]]);
  s2.addRow(['Roots deeper than 3', rootDepth.more]);
  s2.addRow(['Planned but absent', absent.length]);
  [s1, s2].forEach((w) => w.columns.forEach((c) => { c.width = 30; }));
  const xlsx = path.join(REPORT_DIR, 'category-seed.xlsx');
  await wb.xlsx.writeFile(xlsx);
  log(`\nsheet: ${xlsx}`);

  fs.writeFileSync(path.join(REPORT_DIR, 'category-seed.json'), JSON.stringify(
    { before: startCount, after: tree.length, byLevel, rootDepth, absent: absent.map((n) => n.name), stats }, null, 1));

  await browser.close();
})().catch((e) => { console.error('FAILED: ' + e.stack); process.exit(1); });
