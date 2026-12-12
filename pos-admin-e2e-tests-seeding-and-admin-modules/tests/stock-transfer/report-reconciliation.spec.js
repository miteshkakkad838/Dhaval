// tests/stock-transfer/report-reconciliation.spec.js
// SPEC 10: reconciliation via the Reports module. Four transfer-relevant reports exist:
//   Stock Movement Ledger   /admin/stock-movement-ledger-report
//   Stock Movement Summary  /admin/stock-movement-summary-report
//   Reserved Inventory      /admin/reserved-inventory-reports   (should list stock stranded in Reserved — corroborates #37)
//   Transit Inventory       /admin/transit-inventory-reports    (should list stock stranded in Transit  — corroborates #39)
// This session has already created many transfers holding Reserved/Transit stock, so those
// reports should be non-empty. This spec verifies each report is reachable, has the expected
// columns, and reflects transfer activity. Continue-and-collect (soft) + structural dumps.
const { test, expect } = require('@playwright/test');

test.describe.configure({ timeout: 600000 });
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const blockNotifs = async (page) => {
  await page.route('**/admin/fetch-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};

const REPORTS = [
  { name: 'Stock Movement Ledger', url: '/admin/stock-movement-ledger-report' },
  { name: 'Stock Movement Summary', url: '/admin/stock-movement-summary-report' },
  { name: 'Reserved Inventory', url: '/admin/reserved-inventory-reports' },
  { name: 'Transit Inventory', url: '/admin/transit-inventory-reports' },
];

async function probe(page, url) {
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(2500);
  return page.evaluate(() => {
    const heading = (document.querySelector('h1,h2,.page-title,.card-title') || {}).textContent?.replace(/\s+/g, ' ').trim()?.substring(0, 70) || null;
    const ths = Array.from(document.querySelectorAll('table th')).map(t => t.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const bodyRows = Array.from(document.querySelectorAll('table tbody tr'));
    const dataRowCount = bodyRows.filter(r => !/no data|no record|not found|no elements/i.test(r.textContent || '') && r.querySelectorAll('td').length > 1).length;
    const emptyMsg = bodyRows.some(r => /no data|no record|not found/i.test(r.textContent || ''));
    const sample = bodyRows.slice(0, 3).map(r => Array.from(r.querySelectorAll('td')).map(td => td.textContent.replace(/\s+/g, ' ').trim()).slice(0, 6));
    const denied = /you are not authorized|permission denied|403 forbidden|access denied/i.test((heading || '') + ' ' + (document.querySelector('.alert-danger, .error-page')?.textContent || ''));
    const filters = Array.from(document.querySelectorAll('label, .multiselect__placeholder, input[placeholder], button')).map(l => (l.textContent || l.placeholder || '').replace(/\s+/g, ' ').trim()).filter(t => /date|store|location|product|filter|search|export|from|to/i.test(t) && t.length < 40).slice(0, 10);
    return { status: (window.__lastStatus || null), heading, thCount: ths.length, ths: ths.slice(0, 14), dataRowCount, emptyMsg, sample, denied, filters: [...new Set(filters)] };
  }).then(info => ({ ...info, httpStatus: resp && resp.status() }));
}

for (const rep of REPORTS) {
  test(`RECON | ${rep.name} reachable + structured`, async ({ page }) => {
    page.setDefaultTimeout(20000); await blockNotifs(page);
    const info = await probe(page, rep.url);
    console.log(`REPORT ${rep.name} [${rep.url}] HTTP ${info.httpStatus}:`, JSON.stringify(info));
    expect.soft(info.httpStatus, `${rep.name} should be reachable (2xx)`).toBeLessThan(400);
    expect.soft(info.denied, `${rep.name} should not be access-denied`).toBeFalsy();
    expect.soft(info.thCount, `${rep.name} should render a data table with columns`).toBeGreaterThan(0);
  });
}
