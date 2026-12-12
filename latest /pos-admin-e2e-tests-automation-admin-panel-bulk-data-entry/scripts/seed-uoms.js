// scripts/seed-uoms.js
//
// Seed the Unit of Measure vocabulary and its derivatives into QA.
//
// Usage:
//   node scripts/seed-uoms.js                 create everything missing
//   node scripts/seed-uoms.js --dry-run       report what would change, touch nothing
//   node scripts/seed-uoms.js --verify-only   just reconcile and report
//   node scripts/seed-uoms.js --no-cleanup    skip the probe-record tidy-up
//
// HOW IT WRITES
// There is no bulk import in this module and the two forms take ~6s each, so
// ~105 records through the UI would run the best part of fifteen minutes. This
// posts to the SAME endpoints the forms post to, through a real logged-in
// browser context:
//     POST /admin/unit-of-measures                  {name, allow_decimal_qty}
//     POST /admin/unit-of-measures/<id>/derivatives {name, ratio, derivative_type}
// The tests in tests/admin/add-uom.spec.js drive the real UI; this only fills.
//
// WHY IT NEVER ARCHIVES
// Archiving a UOM is irreversible — no archived view, no restore, and the name
// stays reserved forever (issue #66). So this script only ever creates and
// renames. Anything it cannot use it renames into something useful rather than
// archiving it.

const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');
const { UOMS, EXISTING_UOM_DERIVATIVES } = require('./uom-data');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '.env') });

const DRY_RUN = process.argv.includes('--dry-run');
const VERIFY_ONLY = process.argv.includes('--verify-only');
const NO_CLEANUP = process.argv.includes('--no-cleanup');
const REPORT_DIR = path.resolve(ROOT, 'reports');

const DERIVATIVE_TYPE = { Ratio: 1, Flat: 2 };

// Records left behind by exploratory probing of this module. Rather than
// archive them — which would burn their names permanently — they are renamed
// into units the catalogue actually wants.
const PROBE_RENAMES = [
  { match: /^QA UOM Probe /i, to: 'Dozen' },
  { match: /^B{200,}/, to: 'Half Dozen' },
];
const PROBE_DERIVATIVES = /^(Dig|Q001|DecQty|FlatProbe|NoType|SharedName)/i;

async function login(ctx) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(r, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
  }
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await page.fill('[name="username"]', process.env.POS_USERNAME);
  await page.fill('[name="password"]', process.env.POS_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard', { timeout: 60000 });
  // The first POST straight after login does not stick, so warm the session.
  await page.goto('/admin/unit-of-measures/create', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  return page;
}

/** Every UOM in the list, paged to the end — one read under-reports past page 1. */
async function readAllUoms(page) {
  await page.goto('/admin/unit-of-measures', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(2200);

  const toggle = page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
  if (await toggle.count()) {
    await toggle.click().catch(() => {});
    await page.waitForTimeout(900);
    const sizes = page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
      .filter({ hasText: /^\s*\d+\s*$/ });
    const n = await sizes.count();
    if (n) { await sizes.nth(n - 1).click().catch(() => {}); await page.waitForTimeout(3000); }
  }

  const read = () => page.evaluate(() => {
    const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.trim());
    const iName = heads.indexOf('Name');
    const footer = document.querySelector('.jtable-footer__count')?.innerText.replace(/\s+/g, ' ').trim() || '';
    const m = footer.match(/Showing\s+([\d,]+)[–-]([\d,]+)\s+of\s+([\d,]+)/i);
    return {
      rows: [...document.querySelectorAll('tbody tr')]
        .filter((r) => !/No records to show/i.test(r.innerText))
        .map((r) => {
          const a = r.querySelector('a[href*="/edit"]');
          return {
            name: (r.querySelectorAll('td')[iName]?.innerText || '').trim(),
            id: a ? (a.getAttribute('href').match(/unit-of-measures\/(\d+)\/edit/) || [])[1] : null,
          };
        }).filter((x) => x.name),
      total: m ? parseInt(m[3].replace(/,/g, ''), 10) : null,
    };
  });

  const all = [];
  const first = await read();
  all.push(...first.rows);
  const perPage = first.rows.length || 1;
  const pages = first.total ? Math.ceil(first.total / perPage) : 1;
  for (let p = 2; p <= pages && p <= 40; p += 1) {
    const numbered = page.locator('.page-link').filter({ hasText: new RegExp(`^\\s*${p}\\s*$`) }).first();
    if (await numbered.count() && await numbered.isEnabled().catch(() => false)) {
      await numbered.click().catch(() => {});
    } else {
      const arrows = page.locator('.page-link').filter({ hasText: /^\s*$/ });
      const n = await arrows.count();
      if (n < 2) break;
      await arrows.nth(n - 2).click().catch(() => {});
    }
    await page.waitForTimeout(2200);
    all.push(...(await read()).rows);
  }
  return { rows: all, total: first.total };
}

async function readDerivatives(page, uomId) {
  await page.goto(`/admin/unit-of-measures/${uomId}/derivatives`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1500);
  return page.evaluate(() => {
    const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.trim());
    const iN = heads.indexOf('Name'); const iT = heads.indexOf('Type'); const iV = heads.indexOf('Value');
    return [...document.querySelectorAll('tbody tr')]
      .filter((r) => !/No records to show/i.test(r.innerText))
      .map((r) => {
        const t = [...r.querySelectorAll('td')];
        return {
          name: (t[iN]?.innerText || '').trim(),
          type: (t[iT]?.innerText || '').trim(),
          value: (t[iV]?.innerText || '').trim(),
        };
      });
  });
}

function makeSender(page, xsrf, method = 'post') {
  return async (url, data) => {
    // NEVER send `x-inertia` — Inertia answers 409 (asset-version conflict)
    // even when the record IS created, which makes the status meaningless.
    const res = await page.request[method](url, {
      data,
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'XMLHttpRequest',
        ...(xsrf ? { 'x-xsrf-token': xsrf } : {}),
      },
    }).catch(() => null);
    if (!res) return { outcome: 'error', detail: 'request threw' };
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    if (/has already been taken/i.test(body)) return { outcome: 'duplicate' };
    const m = body.match(/"(?:message|error)":"([^"]{0,160})"/);
    if (res.status() >= 400) return { outcome: `http-${res.status()}`, detail: m ? m[1] : '' };
    return { outcome: 'ok' };
  };
}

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
  const post = makeSender(page, xsrf, 'post');
  const put = makeSender(page, xsrf, 'put');

  let { rows: existing, total } = await readAllUoms(page);
  console.log(`UOMs already in QA: ${existing.length} (footer says ${total})`);
  console.log(`  ${existing.map((r) => r.name).slice(0, 8).join(', ')}${existing.length > 8 ? ' …' : ''}\n`);

  // ─── 0. tidy up what exploratory probing left behind ────────────────────
  if (!NO_CLEANUP && !VERIFY_ONLY) {
    for (const { match, to } of PROBE_RENAMES) {
      const probe = existing.find((r) => match.test(r.name));
      if (!probe) continue;
      if (existing.some((r) => r.name.toLowerCase() === to.toLowerCase())) {
        console.log(`cleanup: "${to}" already exists, leaving probe row ${probe.id} alone`);
        continue;
      }
      if (DRY_RUN) { console.log(`cleanup (dry): would rename ${probe.id} -> ${to}`); continue; }
      // The edit form uses PUT /<id>/update — not a POST to the collection.
      const r = await put(`/admin/unit-of-measures/${probe.id}/update`, { name: to, allow_decimal_qty: false });
      console.log(`cleanup: renamed #${probe.id} "${probe.name.slice(0, 24)}…" -> "${to}" (${r.outcome})`);
    }

    // Drop probe derivatives wherever they ended up. Derivatives DO delete, so
    // unlike their parent UOMs these leave nothing behind.
    for (const row of existing) {
      const junk = (await readDerivatives(page, row.id)).filter((d) => PROBE_DERIVATIVES.test(d.name));
      for (const d of junk) {
        if (DRY_RUN) { console.log(`cleanup (dry): would delete derivative "${d.name}" on ${row.name}`); continue; }
        await page.goto(`/admin/unit-of-measures/${row.id}/derivatives`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(1500);
        const tr = page.locator('tbody tr', { hasText: d.name }).first();
        if (!(await tr.count())) continue;
        await tr.locator('button.action-pill--danger, button:has-text("Delete")').first().click();
        await page.waitForTimeout(1300);
        await page.locator('.alertify .ajs-dialog button.ajs-ok').click().catch(() => {});
        await page.waitForTimeout(2000);
        console.log(`cleanup: removed probe derivative "${d.name}" from ${row.name}`);
      }
    }
    ({ rows: existing, total } = await readAllUoms(page));
  }

  const byName = new Map(existing.map((r) => [r.name.toLowerCase(), r]));

  // ─── 1. create the missing UOMs ────────────────────────────────────────
  const stats = { uomOk: 0, uomDup: 0, uomErr: 0, derOk: 0, derDup: 0, derErr: 0 };
  const created = [];
  if (!VERIFY_ONLY) {
    console.log(`creating up to ${UOMS.length} UOMs…`);
    for (const u of UOMS) {
      if (byName.has(u.name.toLowerCase())) { stats.uomDup += 1; continue; }
      if (DRY_RUN) { console.log(`  (dry) would create ${u.name}`); continue; }
      const r = await post('/admin/unit-of-measures', { name: u.name, allow_decimal_qty: u.decimal });
      if (r.outcome === 'ok') { stats.uomOk += 1; created.push(u.name); }
      else if (r.outcome === 'duplicate') stats.uomDup += 1;
      else { stats.uomErr += 1; console.log(`  ! ${u.name}: ${r.outcome} ${r.detail || ''}`); }
    }
    console.log(`  created ${stats.uomOk}, already present ${stats.uomDup}, failed ${stats.uomErr}\n`);
  }

  // ─── 2. attach the derivatives ─────────────────────────────────────────
  ({ rows: existing, total } = await readAllUoms(page));
  const idOf = new Map(existing.map((r) => [r.name.toLowerCase(), r.id]));

  const plan = [
    ...UOMS.map((u) => [u.name, u.derivatives || []]),
    ...Object.entries(EXISTING_UOM_DERIVATIVES),
  ].filter(([, ds]) => ds.length);

  if (!VERIFY_ONLY) {
    console.log(`attaching derivatives to ${plan.length} UOMs…`);
    for (const [uomName, ds] of plan) {
      const id = idOf.get(uomName.toLowerCase());
      if (!id) { console.log(`  ! no UOM "${uomName}" — skipped`); stats.derErr += ds.length; continue; }
      const have = new Set((await readDerivatives(page, id)).map((d) => d.name.toLowerCase()));
      for (const d of ds) {
        if (have.has(d.name.toLowerCase())) { stats.derDup += 1; continue; }
        if (DRY_RUN) { console.log(`  (dry) ${uomName} -> ${d.name} ${d.qty}`); continue; }
        const r = await post(`/admin/unit-of-measures/${id}/derivatives`, {
          name: d.name, ratio: String(d.qty), derivative_type: DERIVATIVE_TYPE[d.type || 'Ratio'],
        });
        if (r.outcome === 'ok') stats.derOk += 1;
        else if (r.outcome === 'duplicate') stats.derDup += 1;
        else { stats.derErr += 1; console.log(`  ! ${uomName}/${d.name}: ${r.outcome} ${r.detail || ''}`); }
      }
    }
    console.log(`  created ${stats.derOk}, already present ${stats.derDup}, failed ${stats.derErr}\n`);
  }

  // ─── 3. reconcile against what the list really shows ────────────────────
  ({ rows: existing, total } = await readAllUoms(page));
  const listed = new Set(existing.map((r) => r.name.toLowerCase()));
  const missing = UOMS.filter((u) => !listed.has(u.name.toLowerCase())).map((u) => u.name);
  console.log(`list now holds ${existing.length} UOMs (footer ${total}); absent of the target: ${missing.length}`);
  if (existing.length !== total) console.log('  paging is incomplete — collected count does not match the footer');
  if (missing.length) console.log('  ' + JSON.stringify(missing));

  // derivative reconcile + the sheet
  const wb = new ExcelJS.Workbook();
  const sU = wb.addWorksheet('UOMs');
  sU.addRow(['Id', 'Name', 'Allow Decimal', 'Derivatives']);
  sU.getRow(1).font = { bold: true };
  const sD = wb.addWorksheet('Derivatives');
  sD.addRow(['UOM', 'Derivative', 'Type', 'Value', 'Reads as']);
  sD.getRow(1).font = { bold: true };

  const wanted = new Map([...UOMS.map((u) => [u.name, u.derivatives || []]), ...Object.entries(EXISTING_UOM_DERIVATIVES)]);
  const derMissing = [];
  let derCount = 0;
  for (const row of existing) {
    const want = wanted.get(row.name);
    const got = await readDerivatives(page, row.id);
    derCount += got.length;
    const decimal = UOMS.find((u) => u.name === row.name)?.decimal;
    sU.addRow([row.id, row.name, decimal === undefined ? '(pre-existing)' : (decimal ? 'Yes' : 'No'),
      got.map((d) => `${d.name} ${d.value}`).join(', ')]);
    for (const d of got) sD.addRow([row.name, d.name, d.type, d.value, `1 ${row.name} = ${d.value} ${d.name}`]);
    if (want) {
      const have = new Set(got.map((d) => d.name.toLowerCase()));
      for (const d of want) if (!have.has(d.name.toLowerCase())) derMissing.push(`${row.name} -> ${d.name}`);
    }
  }
  sU.columns.forEach((c) => { c.width = 26; });
  sD.columns.forEach((c) => { c.width = 22; });
  const xlsx = path.join(REPORT_DIR, 'uom-seed.xlsx');
  await wb.xlsx.writeFile(xlsx);

  console.log(`derivatives across all UOMs: ${derCount}; planned-but-absent: ${derMissing.length}`);
  if (derMissing.length) console.log('  ' + JSON.stringify(derMissing));
  console.log(`\nsheet: ${xlsx}`);

  fs.writeFileSync(path.join(REPORT_DIR, 'uom-seed.json'), JSON.stringify(
    { total, uomCount: existing.length, derivativeCount: derCount, created, missing, derMissing, stats }, null, 2));

  await browser.close();
})().catch((e) => { console.error('FAILED: ' + e.stack); process.exit(1); });
