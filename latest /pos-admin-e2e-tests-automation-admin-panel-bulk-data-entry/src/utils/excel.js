// @ts-check
// src/utils/excel.js
//
// ExcelJS builder for the UPC upload fixtures (PA-001…PA-007, NEG-015).
//
// Files are generated at run time into a per-run temp dir and deleted at the
// end of the run — never committed. The header text is a guess until P3 shows
// us the real template; it lives in one constant so correcting it is one edit.

const ExcelJS = require('exceljs');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { factory, RUN_TOKEN } = require('./dataFactory');

/** TODO(P3): confirm against the app's own import template. */
const UPC_HEADERS = ['UPC', 'Quantity'];

// Per-process directory. Several specs call cleanupFixtures() in afterAll, and
// with parallel workers a shared directory means one spec's teardown deletes
// files another spec is still uploading — an ENOENT that looks like a product
// failure and is not. Each worker now owns its own directory.
const TMP_DIR = path.join(os.tmpdir(), 'at-stock-take-fixtures', `${RUN_TOKEN}-${process.pid}`);

function ensureDir() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  return TMP_DIR;
}

/**
 * @param {{ upc: string, quantity?: number }[]} rows
 * @param {string} kind
 * @param {boolean} [includeHeaders]
 * @returns {Promise<string>}
 */
async function write(rows, kind, includeHeaders = true) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Products');
  if (includeHeaders) sheet.addRow(UPC_HEADERS);
  for (const row of rows) sheet.addRow([row.upc, row.quantity == null ? 1 : row.quantity]);

  const file = path.join(ensureDir(), factory.uploadFileName(kind));
  await workbook.xlsx.writeFile(file);
  return file;
}

/**
 * PA-001 — a clean file of known-good UPCs.
 * @param {string[]} upcs
 */
function validUpcFile(upcs) {
  return write(upcs.map((upc) => ({ upc })), 'valid');
}

/**
 * PA-002 — valid UPCs mixed with ones that do not exist.
 * @param {string[]} valid
 * @param {string[]} unknown
 */
function mixedUpcFile(valid, unknown) {
  return write([...valid, ...unknown].map((upc) => ({ upc })), 'mixed');
}

/**
 * PA-003 — the same UPC repeated; the product must still assign exactly once.
 * @param {string} upc
 * @param {number} [repeats]
 * @param {string} [plusOne]
 */
function duplicateUpcFile(upc, repeats = 3, plusOne) {
  const rows = Array.from({ length: repeats }, () => ({ upc }));
  if (plusOne) rows.push({ upc: plusOne });
  return write(rows, 'duplicate');
}

/** PA-005 — headers, no data rows. */
function emptyUpcFile() {
  return write([], 'empty');
}

/** PA-005 variant — not even a header row. */
function blankUpcFile() {
  return write([], 'blank', false);
}

/**
 * PA-006 — a 5,000-row performance file. Real UPCs are seeded through it so the
 * expected assigned count is knowable; the rest is filler that must not match.
 * @param {string[]} validUpcs
 * @param {number} totalRows
 */
function perfUpcFile(validUpcs, totalRows) {
  const rows = [];
  for (let i = 0; i < totalRows; i += 1) {
    const seeded = validUpcs[i % validUpcs.length];
    rows.push(i % 500 === 0 && seeded ? { upc: seeded } : { upc: `9${String(i).padStart(12, '0')}` });
  }
  return write(rows, 'perf');
}

/**
 * PA-004 — a text file wearing a plausible name.
 * @param {'txt'|'pdf'|'csv'} [ext]
 */
function wrongTypeFile(ext = 'txt') {
  const file = path.join(ensureDir(), factory.uploadFileName('wrongtype', ext));
  fs.writeFileSync(file, 'UPC,Quantity\n0000000000001,1\n', 'utf8');
  return file;
}

/** PA-007 — xlsx extension, garbage bytes. Must be a 4xx, never a 500. */
function corruptXlsxFile() {
  const file = path.join(ensureDir(), factory.uploadFileName('corrupt'));
  fs.writeFileSync(file, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xde, 0xad, 0xbe, 0xef]));
  return file;
}

/**
 * NEG-015 — over the size limit.
 * @param {number} megabytes
 */
function oversizeFile(megabytes) {
  const file = path.join(ensureDir(), factory.uploadFileName('oversize'));
  fs.writeFileSync(file, Buffer.alloc(Math.ceil(megabytes * 1024 * 1024), 0x41));
  return file;
}

/**
 * NEG-015 — a traversal-flavoured filename that must be sanitised.
 * @param {string[]} upcs
 */
function traversalNamedFile(upcs) {
  return write(upcs.map((upc) => ({ upc })), 'traversal');
}

/**
 * Read an exported file back for STK-019.
 * @param {string} filePath
 * @returns {Promise<string[][]>}
 */
async function readSheetRows(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows = [];
  sheet.eachRow((row) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    rows.push(values.map((v) => (v == null ? '' : String(v))));
  });
  return rows;
}

/** Best-effort cleanup; never fails a test. */
function cleanupFixtures() {
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {
    /* temp files are the OS's problem after this */
  }
}

module.exports = {
  UPC_HEADERS,
  fixtureDir: TMP_DIR,
  validUpcFile,
  mixedUpcFile,
  duplicateUpcFile,
  emptyUpcFile,
  blankUpcFile,
  perfUpcFile,
  wrongTypeFile,
  corruptXlsxFile,
  oversizeFile,
  traversalNamedFile,
  readSheetRows,
  cleanupFixtures,
};
