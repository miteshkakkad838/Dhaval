// scripts/seed-employees.js
//
// Bulk-creates employees through the real Add Employee form (no API shortcut,
// so whatever the form validates, this run validates too), then harvests the
// values the app assigned — Id and Card Number — and writes an Excel report.
//
// Employees CANNOT be deleted through the admin UI, so every row this creates
// is permanent in the target environment. Treat the count as a one-way door.
//
// Usage:
//   node scripts/seed-employees.js                        100 employees, default out path
//   node scripts/seed-employees.js --count=25
//   node scripts/seed-employees.js --count=100 --out=reports/employees.xlsx
//   node scripts/seed-employees.js --count=10 --workers=1
//
// Progress is appended to a .jsonl next to the workbook as each employee is
// created, so an interrupted run still leaves a record of what reached the app.

const { chromium } = require('@playwright/test');
const ExcelJS = require('exceljs');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const { EmployeePage } = require(path.resolve(ROOT, 'pages/admin/EmployeePage.js'));

const BASE_URL = process.env.BASE_URL || 'https://posqa.artisanscloud.com.my';
const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

// ─── Args ─────────────────────────────────────────────────────────────────────

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const COUNT = parseInt(arg('count', '100'), 10);
// The workstation has ~6 GB RAM; more than 2 browsers triggers low-memory kills.
const WORKERS = Math.min(parseInt(arg('workers', '2'), 10), 2);
const OUT = path.resolve(ROOT, arg('out', 'reports/employees-seeded.xlsx'));
const JSONL = OUT.replace(/\.xlsx$/i, '.jsonl');

// ─── Test data pools ──────────────────────────────────────────────────────────

// Locations created by our own automation suites — the four that exist in QA
// and are selectable on the employee form. Round-robined across the run.
const LOCATIONS = [
  'Check Save CHK-1782811097689',
  'ZZ Optional Test OPT-1782810669963',
  'Test Store Mandatory',
  'ZZ Test Brandelier BRD-1782804869880',
];

const DESIGNATIONS = [
  'Accountant', 'Brand Manager', 'Customer Support Executive', 'Digital Marketing Manager',
  'Founder & CEO', 'Graphic Designer', 'Inventory Manager', 'Loyalty Program Manager',
  'Operations Manager', 'Sales Executive', 'Store Managers', 'Warehouse Pickers/Packers',
];

const JOB_TYPES = ['Full Time', 'Part Time'];
const EMPLOYEE_GROUP = 'High Table';

const FIRST_NAMES = [
  'Aarav', 'Aisha', 'Arjun', 'Bhavna', 'Chen', 'Divya', 'Farah', 'Gopal', 'Hafiz', 'Indira',
  'Jaya', 'Kavya', 'Lim', 'Manish', 'Nadia', 'Omar', 'Priya', 'Qamar', 'Rahul', 'Siti',
  'Tanvi', 'Uma', 'Vikram', 'Wei', 'Xin', 'Yusuf', 'Zara', 'Ananya', 'Bala', 'Cheryl',
];

const LAST_NAMES = [
  'Sharma', 'Rahman', 'Tan', 'Patel', 'Lim', 'Nair', 'Ibrahim', 'Menon', 'Wong', 'Kaur',
  'Desai', 'Ng', 'Iyer', 'Abdullah', 'Chandran', 'Goh', 'Reddy', 'Hassan', 'Pillai', 'Lee',
];

const STREETS = [
  'Jalan Bukit Bintang', 'Jalan Ampang', 'Jalan Tun Razak', 'Jalan Sultan Ismail',
  'Jalan Raja Chulan', 'Persiaran KLCC', 'Jalan Imbi', 'Jalan Pudu',
];

const AREA_CODES = ['50200', '50450', '55100', '50088', '58000', '43300', '47500', '40150'];

const pick = (arr, i) => arr[i % arr.length];

/** Every generated value that must not collide with an existing employee is keyed off this. */
const RUN_TOKEN = String(Date.now()).slice(-6);

// Mobile number is unique-constrained server-side ("The mobile number has
// already been taken."). The national part must stay 9 digits, which leaves
// exactly 5 for a run seed once the leading digit and 3-digit sequence are
// accounted for — so this is random per run rather than a slice of the clock,
// whose low digits repeat every 100 seconds.
const PHONE_SEED = String(Math.floor(10000 + Math.random() * 90000));

function buildEmployee(i) {
  const n = i + 1;
  const firstName = pick(FIRST_NAMES, i);
  const lastName = pick(LAST_NAMES, i * 3 + 1);
  const seq = String(n).padStart(3, '0');

  return {
    seq: n,
    firstName,
    lastName,
    // Exactly 9 digits: leading 1 + 5-digit run seed + 3-digit sequence.
    // Do NOT truncate this — slicing drops the sequence and every row collides.
    mobileNumber: `1${PHONE_SEED}${seq}`,
    // The server validates the domain, not just the shape — example.com is refused
    email: `qa.emp.${RUN_TOKEN}.${seq}@gmail.com`,
    employeeGroup: n % 2 === 0 ? EMPLOYEE_GROUP : null,
    jobType: pick(JOB_TYPES, i),
    designation: pick(DESIGNATIONS, i),
    staffId: `E${RUN_TOKEN}${seq}`,
    location: pick(LOCATIONS, i),
    addressLine1: `No. ${10 + (i % 180)}, ${pick(STREETS, i)}`,
    addressLine2: `Level ${1 + (i % 12)}, Block ${String.fromCharCode(65 + (i % 6))}`,
    homeContact: `3${PHONE_SEED}${seq}`,
    areaCode: pick(AREA_CODES, i),
    monthsBack: i % 24,
    joiningDay: 1 + (i % 28),
    primaryContactName: `${pick(FIRST_NAMES, i + 7)} ${lastName}`,
    primaryContactPhone: `1${PHONE_SEED}${seq}`.replace(/^1/, '9'),
    icNumber: `${80 + (i % 20)}${String(1 + (i % 12)).padStart(2, '0')}${String(1 + (i % 28)).padStart(2, '0')}14${seq}`,
    // Every 5th employee is left inactive so the data exercises both states
    active: n % 5 !== 0,
  };
}

// ─── Browser helpers ──────────────────────────────────────────────────────────

async function quiet(page) {
  for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(r, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
  }
}

/**
 * Log in ONCE and return the storage-state path every worker then reuses.
 * Two workers logging in concurrently race each other and the second is
 * refused, so this must happen before any worker context is created — the
 * Playwright suite shares one storage state the same way.
 */
async function loginOnce(browser) {
  const ctx = await browser.newContext({ baseURL: BASE_URL });
  const page = await ctx.newPage();
  await quiet(page);
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await page.locator('[name="username"]').waitFor({ state: 'visible', timeout: 30000 });
  await page.fill('[name="username"]', USERNAME);
  await page.fill('[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard', { timeout: 40000 });

  const statePath = path.join(ROOT, 'playwright/.auth', `seed-${RUN_TOKEN}.json`);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  await ctx.storageState({ path: statePath });
  await ctx.close();
  return statePath;
}

/** Fill and submit one employee. Returns the date string the picker settled on. */
async function createOne(page, emp) {
  const p = new EmployeePage(page);

  await page.goto('/admin/employees/create', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});

  await p.fillRequired(emp);
  await p.fillLastName(emp.lastName);
  await p.fillEmail(emp.email);
  if (emp.employeeGroup) await p.selectEmployeeGroup(emp.employeeGroup);
  await p.selectLocation(emp.location);
  await p.fillAddressLine2(emp.addressLine2);
  await p.fillHomeContact(emp.homeContact);
  const dateOfJoining = await p.selectDateOfJoining({ monthsBack: emp.monthsBack, day: emp.joiningDay });
  await p.fillPrimaryContactName(emp.primaryContactName);
  await p.fillPrimaryContactPhone(emp.primaryContactPhone);
  await p.fillIcNumber(emp.icNumber);
  if (emp.active) await p.toggleStatus();   // checkbox is OFF on load

  await p.submit();

  // Race the redirect against the validation message. Waiting only on the
  // redirect makes every rejected row cost the full timeout, which dominates
  // the run — a rejection is already on screen within a second or two.
  const outcome = await Promise.race([
    page.waitForURL(/\/admin\/employees(\?.*)?$/, { timeout: 45000 }).then(() => 'created'),
    p.validationMessages.first().waitFor({ state: 'visible', timeout: 45000 }).then(() => 'rejected'),
  ]).catch(() => 'timeout');

  if (outcome !== 'created') {
    const msgs = await p.validationMessages.allInnerTexts().catch(() => []);
    const clean = [...new Set(msgs.map((m) => m.replace(/\s+/g, ' ').trim()).filter(Boolean))];
    const err = new Error(clean.length ? clean.join(' | ') : `no redirect from ${page.url()}`);
    // A field the server rejected will be rejected identically on a retry.
    err.permanent = clean.length > 0;
    throw err;
  }
  return dateOfJoining;
}

// ─── Harvest: read back Id / Card Number the app assigned ─────────────────────

async function harvest(page, prefix, expected) {
  const found = new Map();

  await page.goto('/admin/employees', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  const search = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
  await search.fill(prefix);
  await page.waitForTimeout(3000);

  // The list defaults to 10 rows/page. Raising it to the largest offered size
  // (100) collapses a 10-page walk into a single read.
  const sizeToggle = page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
  if (await sizeToggle.count()) {
    await sizeToggle.click().catch(() => {});
    await page.waitForTimeout(1200);
    const sizes = page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
      .filter({ hasText: /^\s*\d+\s*$/ });
    const n = await sizes.count();
    if (n) {
      await sizes.nth(n - 1).click().catch(() => {});
      await page.waitForTimeout(4000);
    }
  }

  for (let guard = 0; guard < 40; guard += 1) {
    const rows = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].map((r) => {
      const tds = [...r.querySelectorAll('td')].map((t) => t.innerText.replace(/\s+/g, ' ').trim());
      const edit = r.querySelector('a[href*="/edit"]');
      const toggle = r.querySelector('input[type="checkbox"]');
      return {
        id: tds[0], name: tds[1], email: tds[2], location: tds[3], mobile: tds[4],
        cardNumber: tds[5], staffId: tds[6], createdBy: tds[7], createdAt: tds[8],
        statusChecked: toggle ? toggle.checked : null,
        editUrl: edit ? edit.getAttribute('href') : null,
      };
    }));

    for (const r of rows) if (r.staffId) found.set(r.staffId, r);
    if (found.size >= expected) break;

    // Advance to the next page. The pager renders icon-only `.page-link`
    // buttons with NO text and no aria-label — first/prev lead, next/last
    // trail — so "next" is the second from the end, not a :has-text("Next").
    const arrows = page.locator('.page-link').filter({ hasText: /^\s*$/ });
    const arrowCount = await arrows.count();
    if (arrowCount < 2) break;
    const next = arrows.nth(arrowCount - 2);
    if (!(await next.isEnabled().catch(() => false))) break;

    const before = rows[0]?.id;
    await next.click().catch(() => {});
    await page.waitForTimeout(2500);
    const after = await page.evaluate(() => document.querySelector('tbody tr td')?.innerText.trim());
    if (after === before) break;      // pagination did not actually move
  }
  return found;
}

// ─── Excel ────────────────────────────────────────────────────────────────────

/** Merge what we typed with what the app assigned into spreadsheet rows. */
function toRecords(created, harvested) {
  return created.map((e) => {
    const h = harvested.get(e.staffId) || {};
    return {
      seq: e.seq,
      id: h.id || '(not harvested)',
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.email,
      mobileNumber: h.mobile || `60${e.mobileNumber}`,
      employeeGroup: e.employeeGroup || '—',
      jobType: e.jobType,
      designation: e.designation,
      staffId: e.staffId,
      cardNumber: h.cardNumber || '(not harvested)',
      location: e.location,
      addressLine1: e.addressLine1,
      addressLine2: e.addressLine2,
      homeContact: e.homeContact,
      areaCode: e.areaCode,
      dateOfJoining: e.dateOfJoining,
      primaryContactName: e.primaryContactName,
      primaryContactPhone: e.primaryContactPhone,
      icNumber: e.icNumber,
      // Prefer what the list actually shows over what we intended to set
      status: h.statusChecked == null
        ? (e.active ? 'Active' : 'Inactive')
        : (h.statusChecked ? 'Active' : 'Inactive'),
      createdAt: h.createdAt || '',
      editUrl: h.editUrl || '',
    };
  });
}

const COLUMNS = [
  { header: '#', key: 'seq', width: 5 },
  { header: 'Employee Id', key: 'id', width: 12 },
  { header: 'First Name', key: 'firstName', width: 14 },
  { header: 'Last Name', key: 'lastName', width: 14 },
  { header: 'Email', key: 'email', width: 34 },
  { header: 'Mobile (+60)', key: 'mobileNumber', width: 15 },
  { header: 'Employee Group', key: 'employeeGroup', width: 16 },
  { header: 'Job Type', key: 'jobType', width: 11 },
  { header: 'Designation', key: 'designation', width: 26 },
  { header: 'Staff Id', key: 'staffId', width: 14 },
  { header: 'Card Number', key: 'cardNumber', width: 16 },
  { header: 'Location', key: 'location', width: 34 },
  { header: 'Address Line 1', key: 'addressLine1', width: 30 },
  { header: 'Address Line 2', key: 'addressLine2', width: 18 },
  { header: 'Home Contact', key: 'homeContact', width: 14 },
  { header: 'Area Code', key: 'areaCode', width: 10 },
  { header: 'Date of Joining', key: 'dateOfJoining', width: 15 },
  { header: 'Primary Contact', key: 'primaryContactName', width: 20 },
  { header: 'Primary Phone', key: 'primaryContactPhone', width: 15 },
  { header: 'IC Number', key: 'icNumber', width: 16 },
  { header: 'Status', key: 'status', width: 10 },
  { header: 'Created At', key: 'createdAt', width: 22 },
  { header: 'Edit URL', key: 'editUrl', width: 56 },
];

async function writeWorkbook(records, failures, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Playwright seed-employees.js';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Employees', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = COLUMNS;

  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
  sheet.getRow(1).alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 20;

  for (const r of records) {
    const row = sheet.addRow(r);
    if (r.status === 'Inactive') {
      row.getCell('status').font = { color: { argb: 'FFB00020' } };
    }
    if (typeof r.editUrl === 'string' && r.editUrl.startsWith('http')) {
      row.getCell('editUrl').value = { text: r.editUrl, hyperlink: r.editUrl };
      row.getCell('editUrl').font = { color: { argb: 'FF0563C1' }, underline: true };
    }
  }

  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };

  // A second sheet so the run is self-documenting when the file is passed on.
  const info = wb.addWorksheet('Run Info');
  info.columns = [{ header: 'Field', key: 'k', width: 26 }, { header: 'Value', key: 'v', width: 70 }];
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

/**
 * Rebuild the workbook from a previous run's .jsonl, re-harvesting Id and Card
 * Number from the app. Creates nothing — use when the run succeeded but the
 * harvest or the spreadsheet step did not.
 *   node scripts/seed-employees.js --rebuild=reports/employees-100.jsonl
 */
async function rebuild(jsonlPath) {
  const file = path.resolve(ROOT, jsonlPath);
  const created = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  if (!created.length) throw new Error(`no rows in ${file}`);

  const prefix = created[0].staffId.replace(/\d{3}$/, '');
  console.log(`rebuilding from ${created.length} row(s), staff id prefix ${prefix}`);

  const browser = await chromium.launch();
  const storageState = await loginOnce(browser);
  const ctx = await browser.newContext({ baseURL: BASE_URL, storageState });
  const page = await ctx.newPage();
  await quiet(page);
  const harvested = await harvest(page, prefix, created.length);
  console.log(`harvested ${harvested.size} of ${created.length} row(s)`);
  await ctx.close();
  await browser.close();
  fs.rmSync(storageState, { force: true });

  return { created, harvested, prefix };
}

(async () => {
  if (!USERNAME || !PASSWORD) throw new Error('Missing POS_USERNAME / POS_PASSWORD in .env');

  const started = new Date();

  // ── Rebuild-only path: no employee is created ──
  const rebuildFrom = arg('rebuild', null);
  if (rebuildFrom) {
    const { created, harvested, prefix } = await rebuild(rebuildFrom);
    created.sort((a, b) => a.seq - b.seq);
    await writeWorkbook(toRecords(created, harvested), [], {
      Environment: BASE_URL,
      'Staff Id prefix': prefix,
      Created: created.length,
      'Ids harvested': harvested.size,
      Locations: LOCATIONS.join(' | '),
      Rebuilt: new Date().toISOString(),
      Source: rebuildFrom,
      Note: 'Rebuilt from an earlier run; no employees were created by this invocation. Employees cannot be deleted through the admin UI.',
    });
    console.log(`\nworkbook → ${OUT}`);
    return;
  }

  console.log(`seeding ${COUNT} employees into ${BASE_URL} with ${WORKERS} worker(s)`);
  console.log(`run token ${RUN_TOKEN} → staff ids E${RUN_TOKEN}001 … E${RUN_TOKEN}${String(COUNT).padStart(3, '0')}`);

  const planned = Array.from({ length: COUNT }, (_, i) => buildEmployee(i));
  fs.mkdirSync(path.dirname(JSONL), { recursive: true });
  fs.writeFileSync(JSONL, '');

  const browser = await chromium.launch();
  const storageState = await loginOnce(browser);
  const created = [];
  const failures = [];
  let cursor = 0;

  const worker = async (id) => {
    const ctx = await browser.newContext({ baseURL: BASE_URL, storageState });
    const page = await ctx.newPage();
    await quiet(page);

    for (;;) {
      const i = cursor++;
      if (i >= planned.length) break;
      const emp = planned[i];

      let lastErr = null;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          const dateOfJoining = await createOne(page, emp);
          const rec = { ...emp, dateOfJoining };
          created.push(rec);
          fs.appendFileSync(JSONL, JSON.stringify(rec) + '\n');
          console.log(`  [w${id}] ${String(emp.seq).padStart(3)} ok  ${emp.staffId}  ${emp.firstName} ${emp.lastName}  (${emp.location.slice(0, 22)})`);
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e.message.replace(/\s+/g, ' ').slice(0, 200);
          if (e.permanent || attempt === 2) {
            failures.push({ seq: emp.seq, staffId: emp.staffId, reason: lastErr });
            console.log(`  [w${id}] ${String(emp.seq).padStart(3)} FAIL ${emp.staffId}: ${lastErr}`);
            break;
          }
        }
      }
    }
    await ctx.close();
  };

  await Promise.all(Array.from({ length: WORKERS }, (_, i) => worker(i + 1)));
  console.log(`\ncreated ${created.length}/${COUNT}, ${failures.length} failed — harvesting ids…`);

  // Harvest the app-assigned Id / Card Number for everything that was created
  const hctx = await browser.newContext({ baseURL: BASE_URL, storageState });
  const hpage = await hctx.newPage();
  await quiet(hpage);
  const harvested = await harvest(hpage, `E${RUN_TOKEN}`, created.length);
  console.log(`harvested ${harvested.size} row(s) from the list`);
  await hctx.close();
  await browser.close();
  fs.rmSync(storageState, { force: true });   // per-run auth state, not worth keeping

  created.sort((a, b) => a.seq - b.seq);
  const records = toRecords(created, harvested);

  const finished = new Date();
  await writeWorkbook(records, failures, {
    Environment: BASE_URL,
    'Run token': RUN_TOKEN,
    'Staff Id prefix': `E${RUN_TOKEN}`,
    Requested: COUNT,
    Created: created.length,
    Failed: failures.length,
    'Ids harvested': harvested.size,
    Locations: LOCATIONS.join(' | '),
    'Started': started.toISOString(),
    'Finished': finished.toISOString(),
    'Duration (min)': ((finished - started) / 60000).toFixed(1),
    Note: 'Employees cannot be deleted through the admin UI; these records are permanent.',
  });

  console.log(`\nworkbook → ${OUT}`);
  console.log(`raw rows → ${JSONL}`);
  console.log(`done in ${((finished - started) / 60000).toFixed(1)} min`);
})().catch((e) => { console.error('SEED FAILED: ' + e.stack); process.exit(1); });
