// scripts/discover.js
//
// P3 selector discovery. `playwright codegen` needs a human at the keyboard, so
// this does the same job programmatically: log in, walk the app, and print the
// real hooks each screen offers (data-testid first, then name/label/placeholder,
// then structure).
//
// Reads credentials from .env at run time. Prints findings only — it never
// writes to selectors.js; that edit stays deliberate.
//
// Usage:
//   node scripts/discover.js menu               dump the navigation tree
//   node scripts/discover.js probe <path...>    try URLs, report what renders
//   node scripts/discover.js screen <path>      dump every hook on one screen

const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const BASE_URL = process.env.BASE_URL || 'https://posqa.artisanscloud.com.my';
const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

async function login(page) {
  await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
  // Let the SPA hydrate before typing, or Vue can re-render the fields empty.
  await page.locator('[name="username"]').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForLoadState('networkidle').catch(() => {});

  await page.fill('[name="username"]', USERNAME);
  await page.fill('[name="password"]', PASSWORD);

  const typed = await page.inputValue('[name="username"]');
  if (typed !== USERNAME) {
    throw new Error(`the username field did not hold what was typed (got ${typed.length} chars)`);
  }

  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST', { timeout: 30000 }).catch(() => null),
    page.click('button[type="submit"]'),
  ]);
  if (response) {
    console.log(`  login POST ${response.status()} ${response.url().replace(BASE_URL, '')}`);
  }

  try {
    await page.waitForURL('**/admin/dashboard', { timeout: 30000 });
    return;
  } catch {
    // Report what the app actually said instead of a bare timeout — the reason
    // matters (bad credentials vs a changed form vs an extra step).
    const url = page.url();
    const visibleText = await page
      .evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 600))
      .catch(() => '');
    const errors = await page
      .locator('.invalid-feedback, .alert, .text-danger, [role="alert"]')
      .allInnerTexts()
      .catch(() => []);
    await page.screenshot({ path: 'test-results/discovery-login.png' }).catch(() => {});
    throw new Error(
      `login did not reach /admin/dashboard\n` +
        `  landed on : ${url}\n` +
        `  messages  : ${errors.map((e) => e.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ') || '(none)'}\n` +
        `  page text : ${visibleText}\n` +
        `  screenshot: test-results/discovery-login.png`,
    );
  }
}

/** Silence the notification poller the existing suite also blocks. */
async function quiet(page) {
  for (const route of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(route, (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }),
    );
  }
}

async function dumpMenu(page) {
  // Expand every collapsible menu so nested entries are in the DOM.
  for (let pass = 0; pass < 3; pass += 1) {
    const toggles = await page.locator('a[data-bs-toggle], a.has-arrow, li.sidebar-item > a').all();
    for (const toggle of toggles) {
      await toggle.click({ timeout: 1500 }).catch(() => {});
    }
  }

  const links = await page.evaluate(() => {
    const seen = new Set();
    return [...document.querySelectorAll('a[href]')]
      .map((a) => ({
        text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
        href: a.getAttribute('href') || '',
      }))
      .filter((l) => l.text && l.href && l.href !== '#' && !l.href.startsWith('javascript'))
      .filter((l) => {
        const key = `${l.text}|${l.href}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  });

  console.log(`\n=== NAVIGATION (${links.length} links) ===`);
  for (const l of links) console.log(`  ${l.text.padEnd(42)} ${l.href}`);

  const KEYWORDS = /sub-?location|floor|aisle|shelf|bin|stock.?take|account.?setup|inventory/i;
  const hits = links.filter((l) => KEYWORDS.test(l.text) || KEYWORDS.test(l.href));
  console.log(`\n=== FEATURE-RELEVANT LINKS (${hits.length}) ===`);
  for (const l of hits) console.log(`  ${l.text.padEnd(42)} ${l.href}`);
}

async function probe(page, paths) {
  console.log('\n=== URL PROBE ===');
  for (const p of paths) {
    const url = p.startsWith('http') ? p : `${BASE_URL}${p}`;
    let status = 0;
    let title = '';
    let marker = '';
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      status = response ? response.status() : 0;
      title = (await page.title()).slice(0, 60);
      const h = page.locator('h1, h2, h4, .page-title, .card-title').first();
      marker = (await h.innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ').slice(0, 60);
    } catch (error) {
      marker = `ERROR: ${String(error.message).split('\n')[0].slice(0, 70)}`;
    }
    const finalUrl = page.url().replace(BASE_URL, '');
    console.log(`  ${String(status).padEnd(4)} ${p.padEnd(46)} → ${finalUrl.padEnd(40)} ${marker}`);
  }
}

async function dumpScreen(page, target) {
  const url = target.startsWith('http') ? target : `${BASE_URL}${target}`;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500); // SPA render; discovery only, never in a spec

  console.log(`\n=== SCREEN ${target} (HTTP ${response ? response.status() : '?'}) → ${page.url()} ===`);

  const info = await page.evaluate(() => {
    const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    return {
      testids: [...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')),
      inputs: [...document.querySelectorAll('input, select, textarea')].map((e) => ({
        tag: e.tagName.toLowerCase(),
        type: e.getAttribute('type') || '',
        name: e.getAttribute('name') || '',
        id: e.id || '',
        placeholder: e.getAttribute('placeholder') || '',
        cls: (e.className || '').toString().slice(0, 50),
      })),
      buttons: [...document.querySelectorAll('button, a.btn, [role="button"]')].map((e) => ({
        text: text(e),
        type: e.getAttribute('type') || '',
        cls: (e.className || '').toString().slice(0, 45),
      })),
      labels: [...document.querySelectorAll('label')].map((e) => text(e)).filter(Boolean),
      tables: [...document.querySelectorAll('table')].map((t) => ({
        headers: [...t.querySelectorAll('thead th')].map((h) => text(h)),
        rowCount: t.querySelectorAll('tbody tr').length,
        cls: (t.className || '').toString().slice(0, 40),
      })),
      multiselects: [...document.querySelectorAll('.multiselect')].map((m) => {
        const input = m.querySelector('input');
        return {
          placeholder: input ? input.getAttribute('placeholder') || '' : '',
          text: text(m).slice(0, 40),
        };
      }),
      headings: [...document.querySelectorAll('h1,h2,h3,h4,h5')].map((e) => text(e)).filter(Boolean),
      links: [...document.querySelectorAll('a[href]')]
        .map((a) => ({ text: text(a), href: a.getAttribute('href') || '' }))
        .filter((l) => l.text && l.href && l.href !== '#' && !l.href.startsWith('javascript')),
    };
  });

  const show = (label, rows, format) => {
    console.log(`\n-- ${label} (${rows.length}) --`);
    for (const row of rows.slice(0, 40)) console.log(`   ${format(row)}`);
  };

  show('headings', info.headings, (h) => h);
  show('links', info.links, (l) => `${l.text} → ${l.href}`);
  show('data-testid', info.testids, (t) => t);
  show('inputs', info.inputs, (i) =>
    `${i.tag}${i.type ? `[${i.type}]` : ''} name="${i.name}" id="${i.id}" placeholder="${i.placeholder}" .${i.cls}`);
  show('multiselects', info.multiselects, (m) => `placeholder="${m.placeholder}"  text="${m.text}"`);
  show('labels', info.labels, (l) => l);
  show('buttons', info.buttons, (b) => `"${b.text}" type=${b.type} .${b.cls}`);
  show('tables', info.tables, (t) => `[${t.headers.join(' | ')}] rows=${t.rowCount} .${t.cls}`);
}

/**
 * Candidate paths for the feature, following the app's existing /admin/<plural>
 * convention (/admin/locations, /admin/stock-transfers, …). The probe reports
 * which ones actually exist, so the guesses cost nothing.
 */
const CANDIDATE_PATHS = [
  '/admin/floors', '/admin/sub-locations', '/admin/sublocations',
  '/admin/aisles', '/admin/shelves', '/admin/shelfs', '/admin/bins',
  '/admin/stock-takes', '/admin/stock-take', '/admin/stocktakes',
  '/admin/floors/create', '/admin/aisles/create', '/admin/shelves/create',
  '/admin/bins/create', '/admin/stock-takes/create',
  '/admin/stock-position', '/admin/locations',
];

/** One command that does the whole of P3's reconnaissance. */
async function sweep(page) {
  await dumpMenu(page);
  await probe(page, CANDIDATE_PATHS);

  // Dump every list screen that answered, plus its create form.
  const alive = [];
  for (const p of CANDIDATE_PATHS) {
    const response = await page
      .goto(`${BASE_URL}${p}`, { waitUntil: 'domcontentloaded', timeout: 20000 })
      .catch(() => null);
    const landed = page.url().replace(BASE_URL, '');
    if (response && response.status() === 200 && landed.startsWith(p)) alive.push(p);
  }

  console.log(`\n=== DUMPING ${alive.length} LIVE SCREENS ===`);
  for (const p of alive) await dumpScreen(page, p);
}

(async () => {
  if (!USERNAME || !PASSWORD) {
    console.error('Missing POS_USERNAME / POS_PASSWORD in .env — cannot run discovery.');
    process.exit(2);
  }

  const [command, ...args] = process.argv.slice(2);
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await quiet(page);

  try {
    // `form` inspects a screen without logging in — used to debug login itself.
    if (command === 'form') {
      await dumpScreen(page, args[0] || '/admin');
      return;
    }

    // `loginerror` submits deliberately bad credentials to find the error
    // element. Verifiable without a working account, so it is worth doing even
    // while the real credentials are rejected.
    if (command === 'loginerror') {
      await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.fill('[name="username"]', 'AT-not-a-real-user');
      await page.fill('[name="password"]', 'AT-not-a-real-password');
      await page.click('button[type="submit"]');
      await page.waitForLoadState('networkidle').catch(() => {});
      const found = await page.evaluate(() => {
        const candidates = [
          '.invalid-feedback', '.alert', '.text-danger', '[role="alert"]',
          '.error', '.help-block', '.toast', '.swal2-popup',
        ];
        const out = [];
        for (const selector of candidates) {
          for (const el of document.querySelectorAll(selector)) {
            const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            if (text) out.push({ selector, cls: String(el.className).slice(0, 60), text: text.slice(0, 100) });
          }
        }
        return out;
      });
      console.log('\n=== LOGIN ERROR ELEMENTS ===');
      if (!found.length) console.log('   (none rendered — the app redirects back with no visible message)');
      for (const f of found) console.log(`   ${f.selector.padEnd(20)} .${f.cls}  "${f.text}"`);
      return;
    }

    await login(page);
    console.log(`Logged in at ${BASE_URL} → ${page.url()}`);

    if (command === 'login') await dumpScreen(page, '/admin/dashboard');
    else if (command === 'menu') await dumpMenu(page);
    else if (command === 'probe') await probe(page, args);
    else if (command === 'screen') await dumpScreen(page, args[0]);
    else if (command === 'all') await sweep(page);
    else if (command === 'feedback') {
      // Capture the two feedback elements no static dump can reach: the
      // validation error (submit empty) and the success toast (submit valid).
      const dumpFeedback = async (label) => {
        const found = await page.evaluate(() => {
          const candidates = [
            '.invalid-feedback', '.alert', '.text-danger', '[role="alert"]', '.error',
            '.toast', '.toastify', '.Vue-Toastification__toast', '.swal2-popup',
            '.notification', '.n-message', '[class*="toast" i]', '[class*="notif" i]',
          ];
          const out = [];
          for (const selector of candidates) {
            for (const el of document.querySelectorAll(selector)) {
              const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
              if (text) out.push({ selector, cls: String(el.className).slice(0, 70), text: text.slice(0, 90) });
            }
          }
          return out;
        });
        console.log(`\n=== ${label} (${found.length}) ===`);
        if (!found.length) console.log('   (nothing rendered)');
        for (const f of found) console.log(`   ${f.selector.padEnd(28)} .${f.cls}\n      "${f.text}"`);
      };

      await page.goto(`${BASE_URL}/admin/floors/create`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      await page.getByRole('button', { name: 'Submit' }).click();
      await page.waitForTimeout(1500);
      await dumpFeedback('VALIDATION ERRORS (empty submit)');

      const token = Math.random().toString(36).slice(2, 7).toUpperCase();
      await page.fill('[name="name"]', `AT-DISCOVERY-${token}`);
      await page.fill('[name="code"]', `ATD${token}`);
      const location = page.locator('.multiselect:has(input[placeholder="Select Location"])');
      await location.locator('.multiselect__tags').click();
      await page.locator('.multiselect__option').first().click();
      await page.getByRole('button', { name: 'Submit' }).click();
      await page.waitForTimeout(1200);
      await dumpFeedback('AFTER SUBMIT WITH NAME + CODE + LOCATION ONLY');
      console.log(`\n   landed on: ${page.url()}`);

      // Now add Brands/Categories/Departments and try again, to see whether the
      // save succeeds and what a success looks like.
      for (const ph of ['Select Brands', 'Select Categories', 'Select Departments']) {
        const ms = page.locator(`.multiselect:has(input[placeholder="${ph}"])`);
        if (!(await ms.count())) continue;
        await ms.locator('.multiselect__tags').click();
        await page.locator('.multiselect__option').first().click();
      }
      await page.getByRole('button', { name: 'Submit' }).click();
      await page.waitForTimeout(1500);
      await dumpFeedback('AFTER SUBMIT WITH ALL FILTERS SET');
      const notifier = await page.locator('.alertify-notifier').first().evaluate((el) => el.outerHTML).catch(() => 'not found');
      console.log(`\n   notifier markup: ${notifier}`);
      console.log(`\n   landed on: ${page.url()}`);
    }
    else if (command === 'html') {
      // Print the raw markup of one element — needed when a table's cells have
      // no hook and we must know whether anything but position identifies them.
      await page.goto(`${BASE_URL}${args[0]}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      const html = await page
        .locator(args[1])
        .first()
        .evaluate((el) => el.outerHTML)
        .catch((e) => `NOT FOUND: ${e.message}`);
      console.log(`\n=== ${args[1]} on ${args[0]} ===\n${html.slice(0, 4000)}`);
    }
    else {
      console.log('Usage: node scripts/discover.js <command>');
      console.log('  all           menu + URL probe + a dump of every screen found  ← start here');
      console.log('  menu          navigation tree only');
      console.log('  probe <p...>  try candidate URLs');
      console.log('  screen <p>    dump every hook on one screen');
      console.log('  form <p>      dump a screen without logging in');
      console.log('  loginerror    find the failed-login error element');
    }
  } catch (error) {
    console.error(`\nDISCOVERY FAILED: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
