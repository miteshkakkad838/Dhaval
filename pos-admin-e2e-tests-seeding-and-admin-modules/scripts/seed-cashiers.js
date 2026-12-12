// scripts/seed-cashiers.js
//
// Promotes already-created employees to cashiers through the real Add Cashier
// form, then harvests what the app assigned (Code) and writes an Excel report.
//
// Reads the .jsonl left behind by scripts/seed-employees.js so the cashiers
// line up with employees that are known to exist, and assigns each cashier the
// same location its employee belongs to.
//
// Cashiers CANNOT be deleted through the admin UI (row actions are Edit and
// Change Pin only), so every row this creates is permanent.
//
// Usage:
//   node scripts/seed-cashiers.js --from=reports/employees-100.jsonl --count=10
//   node scripts/seed-cashiers.js --from=reports/employees-100.jsonl --count=10 --out=reports/cashiers.xlsx

const { chromium } = require('@playwright/test');
const ExcelJS = require('exceljs');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const { CashierPage } = require(path.resolve(ROOT, 'pages/admin/CashierPage.js'));

const BASE_URL = process.env.BASE_URL || 'https://posqa.artisanscloud.com.my';
const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const FROM = arg('from', 'reports/employees-100.jsonl');
const COUNT = parseInt(arg('count', '10'), 10);
const SKIP = parseInt(arg('skip', '0'), 10);   // employees already promoted
const WORKERS = Math.min(parseInt(arg('workers', '2'), 10), 2);
const OUT = path.resolve(ROOT, arg('out', 'reports/cashiers-seeded.xlsx'));
const JSONL = OUT.replace(/\.xlsx$/i, '.jsonl');

// The only cashier group that exists in QA.
const CASHIER_GROUP = 'Front Desk Cashiers';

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
  await page.waitForURL('**/admin/dashboard', { timeout: 40000 });

  const statePath = path.join(ROOT, 'playwright/.auth', `cashier-${token}.json`);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  await ctx.storageState({ path: statePath });
  await ctx.close();
  return statePath;
}

async function createOne(page, c) {
  const p = new CashierPage(page);

  await page.goto('/admin/cashiers/create', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});

  await p.selectEmployeeByStaffId(c.staffId);
  await p.fillUsername(c.username);
  await p.fillPin(c.pin);
  await p.selectCashierGroup(CASHIER_GROUP);
  await p.selectLocations(c.locations);
  await p.submit();

  // Race the redirect against the validation message so a rejected row costs
  // a second rather than the full redirect timeout.
  const outcome = await Promise.race([
    page.waitForURL(/\/admin\/cashiers(\?.*)?$/, { timeout: 45000 }).then(() => 'created'),
    p.validationMessages.first().waitFor({ state: 'visible', timeout: 45000 }).then(() => 'rejected'),
  ]).catch(() => 'timeout');

  if (outcome !== 'created') {
    const msgs = await p.validationMessages.allInnerTexts().catch(() => []);
    const clean = [...new Set(msgs.map((m) => m.replace(/\s+/g, ' ').trim()).filter(Boolean))];
    const err = new Error(clean.length ? clean.join(' | ') : `no redirect from ${page.url()}`);
    err.permanent = clean.length > 0;   // the server will reject identical data again
    throw err;
  }
}

/** Read back Code / Name / Locations the app stored, keyed by staff id. */
async function harvest(page, staffIds) {
  const found = new Map();

  await page.goto('/admin/cashiers', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});

  // Raise the page size so everything fits in one read
  const sizeToggle = page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
  if (await sizeToggle.count()) {
    await sizeToggle.click().catch(() => {});
    await page.waitForTimeout(1200);
    const sizes = page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
      .filter({ hasText: /^\s*\d+\s*$/ });
    const n = await sizes.count();
    if (n) {
      await sizes.nth(n - 1).click().catch(() => {});
      await page.waitForTimeout(3500);
    }
  }

  const rows = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].map((r) => {
    const tds = [...r.querySelectorAll('td')];
    const txt = (i) => (tds[i]?.innerText || '').replace(/\s+/g, ' ').trim();
    const edit = r.querySelector('a[href*="/edit"]');
    const editUrl = edit ? edit.getAttribute('href') : null;

    // The Name cell is `<span>Full Name</span><span><span>Inactive</span></span>`
    // — innerText glues the status badge onto the name ("Chen AbdullahInactive"),
    // so read the name span and the badge separately.
    const nameCell = tds[1];
    const nameSpan = nameCell?.querySelector('span.font-medium');
    const badge = nameCell?.querySelector('span span');

    return {
      staffId: txt(0),
      name: (nameSpan?.innerText || txt(1)).replace(/\s+/g, ' ').trim(),
      status: badge ? badge.innerText.replace(/\s+/g, ' ').trim() : 'Active',
      locations: txt(2),
      username: txt(3),
      code: txt(4),
      createdBy: txt(5),
      createdAt: txt(6),
      editUrl,
      cashierId: editUrl ? (editUrl.match(/cashiers\/(\d+)\/edit/) || [])[1] || '' : '',
    };
  }));
  for (const r of rows) if (staffIds.has(r.staffId)) found.set(r.staffId, r);
  return found;
}

// ─── Excel ────────────────────────────────────────────────────────────────────

const COLUMNS = [
  { header: '#', key: 'seq', width: 5 },
  { header: 'Cashier Id', key: 'cashierId', width: 11 },
  { header: 'Staff Id', key: 'staffId', width: 14 },
  { header: 'Employee Id', key: 'employeeId', width: 12 },
  { header: 'Cashier Name', key: 'name', width: 22 },
  { header: 'Username', key: 'username', width: 20 },
  { header: 'Cashier Code', key: 'code', width: 16 },
  { header: 'PIN', key: 'pin', width: 8 },
  { header: 'Status', key: 'status', width: 10 },
  { header: 'Cashier Group', key: 'cashierGroup', width: 20 },
  { header: 'Locations', key: 'locations', width: 40 },
  { header: 'Designation', key: 'designation', width: 26 },
  { header: 'Email', key: 'email', width: 32 },
  { header: 'Mobile (+60)', key: 'mobile', width: 15 },
  { header: 'Created At', key: 'createdAt', width: 22 },
  { header: 'Edit URL', key: 'editUrl', width: 54 },
];

async function writeWorkbook(records, failures, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Playwright seed-cashiers.js';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Cashiers', { views: [{ state: 'frozen', ySplit: 1 }] });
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

// ─── Main ─────────────────────────────────────────────────────────────────────

/** staffId → Employee Id, read from the employees workbook when it exists. */
async function employeeIdsFrom(xlsxPath) {
  const map = new Map();
  const file = path.resolve(ROOT, xlsxPath);
  if (!fs.existsSync(file)) return map;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.getWorksheet('Employees');
  if (!sheet) return map;
  // Columns are positional once written: 2 = Employee Id, 10 = Staff Id
  sheet.eachRow((row, i) => {
    if (i === 1) return;
    const staffId = row.getCell(10).value;
    const id = row.getCell(2).value;
    if (staffId) map.set(String(staffId), String(id));
  });
  return map;
}

(async () => {
  if (!USERNAME || !PASSWORD) throw new Error('Missing POS_USERNAME / POS_PASSWORD in .env');

  // ── Rebuild-only path: merges one or more cashier .jsonl files, re-harvests
  //    from the app and writes a combined workbook. Creates nothing.
  //    --rebuild=a.jsonl,b.jsonl
  const rebuildFrom = arg('rebuild', null);
  if (rebuildFrom) {
    const rows = rebuildFrom.split(',').flatMap((f) =>
      fs.readFileSync(path.resolve(ROOT, f.trim()), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    const seen = new Map();
    for (const r of rows) seen.set(r.staffId, r);           // last wins on duplicates
    const all = [...seen.values()].sort((a, b) => a.seq - b.seq);
    console.log(`rebuilding from ${all.length} cashier row(s)`);

    const browser = await chromium.launch();
    const token = String(Date.now()).slice(-5);
    const storageState = await loginOnce(browser, token);
    const ctx = await browser.newContext({ baseURL: BASE_URL, storageState });
    const page = await ctx.newPage();
    await quiet(page);
    const harvested = await harvest(page, new Set(all.map((c) => c.staffId)));
    console.log(`harvested ${harvested.size} of ${all.length} row(s)`);
    await ctx.close();
    await browser.close();
    fs.rmSync(storageState, { force: true });

    const empIds = await employeeIdsFrom(arg('employees', 'reports/employees-100.xlsx'));
    const records = all.map((c) => {
      const h = harvested.get(c.staffId) || {};
      return {
        seq: c.seq,
        staffId: c.staffId,
        employeeId: empIds.get(c.staffId) || '',
        name: h.name || `${c.firstName} ${c.lastName}`,
        username: h.username || c.username,
        code: h.code || '(none)',
        cashierId: h.cashierId || '',
        status: h.status || '',
        pin: c.pin,
        cashierGroup: CASHIER_GROUP,
        locations: h.locations || (c.locations || []).join(', '),
        designation: c.designation,
        email: c.email,
        mobile: c.mobile,
        createdAt: h.createdAt || '',
        editUrl: h.editUrl || '',
      };
    });

    await writeWorkbook(records, [], {
      Environment: BASE_URL,
      'Cashier group': CASHIER_GROUP,
      Cashiers: records.length,
      'Codes harvested': harvested.size,
      Source: rebuildFrom,
      Rebuilt: new Date().toISOString(),
      Note: 'Rebuilt from earlier runs; no cashier was created by this invocation. Cashiers cannot be deleted through the admin UI.',
    });
    console.log(`\nworkbook → ${OUT}`);
    return;
  }

  const started = new Date();
  const source = path.resolve(ROOT, FROM);
  const employees = fs.readFileSync(source, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  if (!employees.length) throw new Error(`no employees in ${source}`);

  // The source file is written in completion order by parallel workers, so it
  // must be sorted before "the first N" means employees 001…N.
  employees.sort((a, b) => a.seq - b.seq);

  const token = String(Date.now()).slice(-5);
  const picked = employees.slice(SKIP, SKIP + COUNT).map((e, i) => ({
    seq: SKIP + i + 1,
    staffId: e.staffId,
    firstName: e.firstName,
    lastName: e.lastName,
    designation: e.designation,
    email: e.email,
    mobile: `60${e.mobileNumber}`,
    // Usernames are unique-constrained; the run token keeps reruns from clashing
    username: `${e.firstName}.${e.lastName}.${token}${String(SKIP + i + 1).padStart(2, '0')}`.toLowerCase(),
    // Derive from the absolute position, not the batch index — otherwise a
    // resumed run (--skip) restarts the sequence and repeats earlier PINs.
    pin: String(1000 + ((SKIP + i + 1) * 7) % 9000),
    // A cashier works at the store their employee record belongs to
    locations: [e.location],
  }));

  console.log(`promoting ${picked.length} employee(s) to cashiers on ${BASE_URL}`);
  console.log(`source ${FROM}  ·  group "${CASHIER_GROUP}"  ·  username token ${token}`);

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
      const c = picked[i];

      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          await createOne(page, c);
          created.push(c);
          fs.appendFileSync(JSONL, JSON.stringify(c) + '\n');
          console.log(`  [w${id}] ${String(c.seq).padStart(2)} ok  ${c.staffId}  ${c.username}  pin ${c.pin}  (${c.locations[0].slice(0, 24)})`);
          break;
        } catch (e) {
          const msg = e.message.replace(/\s+/g, ' ').slice(0, 200);
          if (e.permanent || attempt === 2) {
            failures.push({ seq: c.seq, staffId: c.staffId, reason: msg });
            console.log(`  [w${id}] ${String(c.seq).padStart(2)} FAIL ${c.staffId}: ${msg}`);
            break;
          }
        }
      }
    }
    await ctx.close();
  };

  await Promise.all(Array.from({ length: WORKERS }, (_, i) => worker(i + 1)));
  console.log(`\ncreated ${created.length}/${picked.length}, ${failures.length} failed — harvesting codes…`);

  const hctx = await browser.newContext({ baseURL: BASE_URL, storageState });
  const hpage = await hctx.newPage();
  await quiet(hpage);
  const harvested = await harvest(hpage, new Set(created.map((c) => c.staffId)));
  console.log(`harvested ${harvested.size} of ${created.length} row(s)`);
  await hctx.close();
  await browser.close();
  fs.rmSync(storageState, { force: true });

  created.sort((a, b) => a.seq - b.seq);
  const byStaffId = new Map(employees.map((e) => [e.staffId, e]));
  const records = created.map((c) => {
    const h = harvested.get(c.staffId) || {};
    return {
      seq: c.seq,
      staffId: c.staffId,
      employeeId: (byStaffId.get(c.staffId) || {}).employeeId || '',
      name: h.name || `${c.firstName} ${c.lastName}`,
      username: h.username || c.username,
      code: h.code || '(none)',
      cashierId: h.cashierId || '',
      status: h.status || '',
      pin: c.pin,
      cashierGroup: CASHIER_GROUP,
      locations: h.locations || c.locations.join(', '),
      designation: c.designation,
      email: c.email,
      mobile: c.mobile,
      createdAt: h.createdAt || '',
      editUrl: h.editUrl || '',
    };
  });

  const finished = new Date();
  await writeWorkbook(records, failures, {
    Environment: BASE_URL,
    'Source employees': FROM,
    'Cashier group': CASHIER_GROUP,
    'Username token': token,
    Requested: picked.length,
    Created: created.length,
    Failed: failures.length,
    'Codes harvested': harvested.size,
    Started: started.toISOString(),
    Finished: finished.toISOString(),
    'Duration (min)': ((finished - started) / 60000).toFixed(1),
    Note: 'Cashiers cannot be deleted through the admin UI (Edit / Change Pin only); these records are permanent.',
  });

  console.log(`\nworkbook → ${OUT}`);
  console.log(`raw rows → ${JSONL}`);
  console.log(`done in ${((finished - started) / 60000).toFixed(1)} min`);
})().catch((e) => { console.error('SEED FAILED: ' + e.stack); process.exit(1); });
