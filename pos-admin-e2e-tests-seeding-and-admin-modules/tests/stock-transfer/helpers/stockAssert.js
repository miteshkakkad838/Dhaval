// tests/stock-transfer/helpers/stockAssert.js
// Shared four-bucket stock assertion helpers for the Stock Transfer state-machine specs.
//
// The assertion model is non-negotiable: every status transition asserts ALL FOUR
// buckets (Current, Reserved, Transit, Available) at BOTH locations against exact
// numbers, re-queried from a FRESH Stock Positions load (never cached UI).

const { expect } = require('@playwright/test');

/**
 * Assert the four buckets for `product` at `location` equal `expected`.
 * `expected` = { current, reserved, transit, available } (Numbers).
 * `label` is a human tag (e.g. "TO Open — A") so a stuck bucket is obvious in output.
 * Returns the actual reading.
 */
// Hard assert (halts on first mismatch). Use when a single transition must be exact.
async function assertStockPosition(stockPage, product, location, expected, label = '') {
  const actual = await stockPage.getStock(product, location);
  expect(actual, `${label}: no Stock Position row found for "${product}" @ ${location}`).not.toBeNull();
  const tag = (bucket) => `${label} | ${location} | ${bucket}  (C/R/T/A = `
    + `${actual.current}/${actual.reserved}/${actual.transit}/${actual.available}, expected `
    + `${expected.current}/${expected.reserved}/${expected.transit}/${expected.available})`;
  expect(actual.current, tag('Current')).toBe(expected.current);
  expect(actual.reserved, tag('Reserved')).toBe(expected.reserved);
  expect(actual.transit, tag('Transit')).toBe(expected.transit);
  expect(actual.available, tag('Available')).toBe(expected.available);
  return actual;
}

/**
 * SOFT assert (records mismatch, keeps going) — used to collect the whole lifecycle in one
 * pass. Logs a ✓/✗ line per location and pushes a structured record to `sink` (if given).
 */
async function checkStockPosition(stockPage, product, location, expected, label = '', sink = null) {
  const actual = await stockPage.getStock(product, location);
  if (!actual) {
    console.log(`   ✗ ${label} @ ${location}: NO ROW FOUND`);
    expect.soft(actual, `${label} @ ${location}: no Stock Position row`).not.toBeNull();
    if (sink) sink.push({ label, location, expected: [expected.current, expected.reserved, expected.transit, expected.available], actual: null, ok: false });
    return null;
  }
  const A = [actual.current, actual.reserved, actual.transit, actual.available];
  const E = [expected.current, expected.reserved, expected.transit, expected.available];
  const ok = A[0] === E[0] && A[1] === E[1] && A[2] === E[2] && A[3] === E[3];
  const bad = ['Current', 'Reserved', 'Transit', 'Available'].filter((_, i) => A[i] !== E[i]);
  console.log(`   ${ok ? '✓' : '✗'} ${label} @ ${location}: actual[${A.join(',')}] expected[${E.join(',')}]${ok ? '' : '  <<< ' + bad.join('+') + ' mismatch'}`);
  const tag = (b) => `${label} @ ${location} | ${b} (C/R/T/A actual ${A.join('/')} vs expected ${E.join('/')})`;
  expect.soft(actual.current, tag('Current')).toBe(expected.current);
  expect.soft(actual.reserved, tag('Reserved')).toBe(expected.reserved);
  expect.soft(actual.transit, tag('Transit')).toBe(expected.transit);
  expect.soft(actual.available, tag('Available')).toBe(expected.available);
  if (sink) sink.push({ label, location, expected: E, actual: A, ok, bad });
  return actual;
}

/** Capture just Reserved/Transit (fresh) so a "before → after" pair surfaces a stuck bucket. */
async function captureReservedTransit(stockPage, product, location) {
  const s = await stockPage.getStock(product, location);
  return s ? { reserved: s.reserved, transit: s.transit } : { reserved: null, transit: null };
}

/**
 * Assert a whole transition's expected position at BOTH locations, and log the
 * Reserved/Transit before→after pair for each so a lingering bucket is unmistakable.
 * expectedByLoc = { [locationName]: {current,reserved,transit,available} }
 * beforeByLoc   = optional { [locationName]: {reserved, transit} } captured pre-transition.
 */
async function assertTransition(stockPage, product, statusLabel, expectedByLoc, beforeByLoc = {}) {
  const out = {};
  for (const [loc, expected] of Object.entries(expectedByLoc)) {
    const b = beforeByLoc[loc];
    const actual = await assertStockPosition(stockPage, product, loc, expected, `${statusLabel}`);
    if (b) {
      console.log(`   [${statusLabel} @ ${loc}] Reserved ${b.reserved}>${actual.reserved}  Transit ${b.transit}>${actual.transit}`);
    }
    out[loc] = actual;
  }
  return out;
}

module.exports = { assertStockPosition, checkStockPosition, captureReservedTransit, assertTransition };
