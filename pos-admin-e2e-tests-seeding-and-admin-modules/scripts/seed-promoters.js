// scripts/seed-promoters.js
//
// Creates promoters for each store, picking employees that already belong to
// that store so a promoter is never assigned somewhere its employee does not
// work. Reads the .jsonl written by scripts/seed-employees.js.
//
// Promoters CANNOT be deleted through the admin UI (Edit / Change Password
// only), so every row this creates is permanent.
//
// Usage:
//   node scripts/seed-promoters.js --from=reports/employees-100.jsonl --per-location=5
//   node scripts/seed-promoters.js --from=reports/employees-100.jsonl --per-location=5 --skip-first=10
//   node scripts/seed-promoters.js --rebuild=reports/promoters.jsonl --out=reports/promoters.xlsx

const { chromium } = require('@playwright/test');
const ExcelJS = require('exceljs');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const { PromoterPage } = require(path.resolve(ROOT, 'pages/admin/PromoterPage.js'));

const BASE_URL = process.env.BASE_URL || 'https://posqa.artisanscloud.com.my';
const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const FROM = arg('from', 'reports/employees-100.jsonl');
const PER_LOCATION = parseInt(arg('per-location', '5'), 10);
// Employees already promoted to cashiers — skipped so the roles do not overlap.
const SKIP_FIRST = parseInt(arg('skip-first', '10'), 10);
const WORKERS = Math.min(parseInt(arg('workers', '2'), 10), 2);
const OUT = path.resolve(ROOT, arg('out', 'reports/promoters.xlsx'));
const JSONL = OUT.replace(/\.xlsx$/i, '.jsonl');

const PROMOTER_GROUP = 'Fast Fashion Promoters';

// ─── Browser helpers ──────────────────────────────────────────────────────────

async function quiet(page) {
  for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(r, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
  }
}

/** Log in once; concurrent logins race and the second is refused. */
async function loginOnce(browser, token) {
  const ctx = await browser.newContext({ baseURL: BASE_URL });
  const page = await ctx.newPage();
  await quiet(page);
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await page.locator('[name="username"]').waitFor({ state: 'visible', timeout: 30000 });
  await page.fill('[name="username"]', USERNAME);
  await page.fill('[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard', { timeout: 60000 });

  const statePath = path.join(ROOT, 'playwright/.auth', `promoter-${token}.json`);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  await ctx.storageState({ path: statePath });
  await ctx.close();
  return statePath;
}

async function createOne(page, p) {
  const promoter = new PromoterPage(page);

  await page.goto('/admin/promoters/create', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});

  await promoter.selectEmployeeByStaffId(p.staffId);
  // Set Code explicitly — the sibling Cashier form promises to auto-generate a
  // blank code and does not, so do not rely on it here either.
  await promoter.fillCode(p.code);
  await promoter.fillUsername(p.username);
  await promoter.fillPassword(p.password);
  await promoter.selectPromoterGroup(PROMOTER_GROUP);
  await promoter.selectLocations(p.locations);
  await promoter.submit();

  const outcome = await Promise.race([
    page.waitForURL(/\/admin\/promoters(\?.*)?$/, { timeout: 45000 }).then(() => 'created'),
    promoter.validationMessages.first().waitFor({ state: 'visible', timeout: 45000 }).then(() => 'rejected'),
  ]).catch(() => 'timeout');

  if (outcome !== 'created') {
    const msgs = await promoter.validationMessages.allInnerTexts().catch(() => []);
    const clean = [...new Set(msgs.map((m) => m.replace(/\s+/g, ' ').trim()).filter(Boolean))];
    const err = new Error(clean.length ? clean.join(' | ') : `no redirect from ${page.url()}`);
    err.permanent = clean.length > 0;
    throw err;
  }
}

/** Read back what the app stored, keyed by staff id. */
async function harvest(page, staffIds) {
  const found = new Map();

  await page.goto('/admin/promoters', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(2000);

  const sizeToggle = page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
  if (await sizeToggle.count()) {
    await sizeToggle.click().catch(() => {});
    await page.waitForTimeout(1200);
    const sizes = page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
      .filter({ hasText: /^\s*\d+\s*$/ });
    const n = await sizes.count();
    if (n) { await sizes.nth(n - 1).click().catch(() => {}); await page.waitForTimeout(3500); }
  }

  const rows = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].map((r) => {
    const tds = [...r.querySelectorAll('td')];
    const txt = (i) => (tds[i]?.innerText || '').replace(/\s+/g, ' ').trim();
    const edit = r.querySelector('a[href*="/edit"]');
    const editUrl = edit ? edit.getAttribute('href') : null;
    // Like the cashier list, the Name cell can carry a status badge
    const nameSpan = tds[1]?.querySelector('span.font-medium');
    const badge = tds[1]?.querySelector('span span');
    return {
      staffId: txt(0),
      name: (nameSpan?.innerText || txt(1)).replace(/\s+/g, ' ').trim(),
      status: badge ? badge.innerText.replace(/\s+/g, ' ').trim() : 'Active',
      email: txt(2),
      username: txt(3),
      locations: txt(4),
      groups: txt(5),
      createdAt: txt(7),
      editUrl,
      promoterId: editUrl ? (editUrl.match(/promoters\/(\d+)\/edit/) || [])[1] || '' : '',
    };
  }));
  for (const r of rows) if (staffIds.has(r.staffId)) found.set(r.staffId, r);
  return found;
}

// ─── Excel ────────────────────────────────────────────────────────────────────

const COLUMNS = [
  { header: '#', key: 'seq', width: 5 },
  { header: 'Promoter Id', key: 'promoterId', width: 12 },
  { header: 'Staff Id', key: 'staffId', width: 14 },
  { header: 'Promoter Name', key: 'name', width: 22 },
  { header: 'Username', key: 'username', width: 22 },
  { header: 'Password', key: 'password', width: 18 },
  { header: 'Code', key: 'code', width: 16 },
  { header: 'Status', key: 'status', width: 10 },
  { header: 'Promoter Group', key: 'group', width: 22 },
  { header: 'Location', key: 'locations', width: 38 },
  { header: 'Designation', key: 'designation', width: 26 },
  { header: 'Email', key: 'email', width: 32 },
  { header: 'Created At', key: 'createdAt', width: 22 },
  { header: 'Edit URL', key: 'editUrl', width: 54 },
];

async function writeWorkbook(records, failures, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Playwright seed-promoters.js';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Promoters', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = COLUMNS;
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
  sheet.getRow(1).height = 20;

  for (const r of records) {
    const row = sheet.addRow(r);
    if (typeof r.editUrl === 'string' && r.editUrl.startsWith('http')) {
      row.getCell('editUrl').value = { text: r.editUrl, hyperlink: r.editUrl };
      row.getCell('editUrl').font = { color: { argb: 'FF0563C1' }, underline: true };
    }
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };

  const info = wb.addWorksheet('Run Info');
  info.columns = [{ header: 'Field', key: 'k', width: 26 }, { header: 'Value', key: 'v', width: 78 }];
  info.getRow(1).font = { bold: true };
  for (const [k, v] of Object.entries(meta)) info.addRow({ k, v: String(v) });

  if (failures.length) {
    const fail = wb.addWorksheet('Failures');
    fail.columns = [
      { header: '#', key: 'seq', width: 6 },
      { header: 'Staff Id', key: 'staffId', width: 16 },
      { header: 'Reason', key: 'reason', width: 90 },
    ];
    fail.getRow(1).font = { bold: true };
    failures.forEach((f) => fail.addRow(f));
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await wb.xlsx.writeFile(OUT);
}

function toRecords(created, harvested) {
  return created.map((p) => {
    const h = harvested.get(p.staffId) || {};
    return {
      seq: p.seq,
      promoterId: h.promoterId || '',
      staffId: p.staffId,
      name: h.name || `${p.firstName} ${p.lastName}`,
      username: h.username || p.username,
      password: p.password,
      code: p.code,
      status: h.status || '',
      group: h.groups || PROMOTER_GROUP,
      locations: h.locations || p.locations.join(', '),
      designation: p.designation,
      email: h.email || p.email,
      createdAt: h.createdAt || '',
      editUrl: h.editUrl || '',
    };
  });
}

// ─── Main ─────────────────────────────────────────────────────────────────────

(async () => {
  if (!USERNAME || !PASSWORD) throw new Error('Missing POS_USERNAME / POS_PASSWORD in .env');

  const started = new Date();

  // ── Rebuild-only path: re-harvest and rewrite the workbook, create nothing ──
  const rebuildFrom = arg('rebuild', null);
  if (rebuildFrom) {
    const rows = rebuildFrom.split(',').flatMap((f) =>
      fs.readFileSync(path.resolve(ROOT, f.trim()), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    const seen = new Map();
    for (const r of rows) seen.set(r.staffId, r);
    const all = [...seen.values()].sort((a, b) => a.seq - b.seq);
    console.log(`rebuilding from ${all.length} promoter row(s)`);

    const browser = await chromium.launch();
    const token = String(Date.now()).slice(-5);
    const storageState = await loginOnce(browser, token);
    const ctx = await browser.newContext({ baseURL: BASE_URL, storageState });
    const page = await ctx.newPage();
    await quiet(page);
    const harvested = await harvest(page, new Set(all.map((c) => c.staffId)));
    console.log(`harvested ${harvested.size} of ${all.length}`);
    await ctx.close();
    await browser.close();
    fs.rmSync(storageState, { force: true });

    await writeWorkbook(toRecords(all, harvested), [], {
      Environment: BASE_URL,
      'Promoter group': PROMOTER_GROUP,
      Promoters: all.length,
      'Rows harvested': harvested.size,
      Source: rebuildFrom,
      Rebuilt: new Date().toISOString(),
      Note: 'Rebuilt from an earlier run; nothing was created. Promoters cannot be deleted through the admin UI.',
    });
    console.log(`\nworkbook → ${OUT}`);
    return;
  }

  const employees = fs.readFileSync(path.resolve(ROOT, FROM), 'utf8')
    .split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .sort((a, b) => a.seq - b.seq);

  // Staff ids already promoted, so a follow-up run tops up instead of repeating.
  const exclude = new Set(
    (arg('exclude', '') || '').split(',').filter(Boolean).flatMap((f) =>
      fs.readFileSync(path.resolve(ROOT, f.trim()), 'utf8')
        .split('\n').filter(Boolean).map((l) => JSON.parse(l).staffId)),
  );

  // Group the eligible employees by their own store, then take N from each.
  //
  // INACTIVE employees are excluded deliberately: the promoter form accepts
  // one, redirects to the list as though it saved, and persists NOTHING — no
  // validation message, no row. Filtering them here avoids that silent loss.
  const pool = employees.filter((e) =>
    e.seq > SKIP_FIRST && e.active !== false && !exclude.has(e.staffId));
  const byLocation = new Map();
  for (const e of pool) {
    if (!byLocation.has(e.location)) byLocation.set(e.location, []);
    byLocation.get(e.location).push(e);
  }

  const token = String(Date.now()).slice(-5);
  const picked = [];
  let seq = 0;
  for (const [location, list] of byLocation) {
    const take = list.slice(0, PER_LOCATION);
    if (take.length < PER_LOCATION) {
      console.log(`  ! only ${take.length} eligible employee(s) at "${location}"`);
    }
    for (const e of take) {
      seq += 1;
      picked.push({
        seq,
        staffId: e.staffId,
        firstName: e.firstName,
        lastName: e.lastName,
        designation: e.designation,
        email: e.email,
        code: `PRM-${token}-${String(seq).padStart(2, '0')}`,
        username: `${e.firstName}.${e.lastName}.p${token}${String(seq).padStart(2, '0')}`.toLowerCase(),
        password: `Promoter@${token}${seq}`,
        locations: [location],
      });
    }
  }

  console.log(`creating ${picked.length} promoter(s) across ${byLocation.size} location(s) on ${BASE_URL}`);
  console.log(`group "${PROMOTER_GROUP}"  ·  ${PER_LOCATION} per location  ·  token ${token}`);
  for (const [loc, list] of byLocation) console.log(`   ${Math.min(list.length, PER_LOCATION)}  ${loc}`);

  fs.mkdirSync(path.dirname(JSONL), { recursive: true });
  fs.writeFileSync(JSONL, '');

  const browser = await chromium.launch();
  const storageState = await loginOnce(browser, token);
  const created = [];
  const failures = [];
  let cursor = 0;

  const worker = async (id) => {
    const ctx = await browser.newContext({ baseURL: BASE_URL, storageState });
    const page = await ctx.newPage();
    await quiet(page);

    for (;;) {
      const i = cursor++;
      if (i >= picked.length) break;
      const p = picked[i];

      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          await createOne(page, p);
          created.push(p);
          fs.appendFileSync(JSONL, JSON.stringify(p) + '\n');
          console.log(`  [w${id}] ${String(p.seq).padStart(2)} ok  ${p.staffId}  ${p.username}  (${p.locations[0].slice(0, 26)})`);
          break;
        } catch (e) {
          const msg = e.message.replace(/\s+/g, ' ').slice(0, 200);
          if (e.permanent || attempt === 2) {
            failures.push({ seq: p.seq, staffId: p.staffId, reason: msg });
            console.log(`  [w${id}] ${String(p.seq).padStart(2)} FAIL ${p.staffId}: ${msg}`);
            break;
          }
        }
      }
    }
    await ctx.close();
  };

  await Promise.all(Array.from({ length: WORKERS }, (_, i) => worker(i + 1)));
  console.log(`\ncreated ${created.length}/${picked.length}, ${failures.length} failed — harvesting…`);

  const hctx = await browser.newContext({ baseURL: BASE_URL, storageState });
  const hpage = await hctx.newPage();
  await quiet(hpage);
  const harvested = await harvest(hpage, new Set(created.map((c) => c.staffId)));
  console.log(`harvested ${harvested.size} of ${created.length}`);
  await hctx.close();
  await browser.close();
  fs.rmSync(storageState, { force: true });

  created.sort((a, b) => a.seq - b.seq);
  const finished = new Date();
  await writeWorkbook(toRecords(created, harvested), failures, {
    Environment: BASE_URL,
    'Source employees': FROM,
    'Promoter group': PROMOTER_GROUP,
    'Per location': PER_LOCATION,
    'Employees skipped (cashiers)': SKIP_FIRST,
    Requested: picked.length,
    Created: created.length,
    Failed: failures.length,
    'Rows harvested': harvested.size,
    Started: started.toISOString(),
    Finished: finished.toISOString(),
    'Duration (min)': ((finished - started) / 60000).toFixed(1),
    Note: 'Promoters cannot be deleted through the admin UI (Edit / Change Password only); these records are permanent.',
  });

  console.log(`\nworkbook → ${OUT}`);
  console.log(`raw rows → ${JSONL}`);
  console.log(`done in ${((finished - started) / 60000).toFixed(1)} min`);
})().catch((e) => { console.error('SEED FAILED: ' + e.stack); process.exit(1); });
