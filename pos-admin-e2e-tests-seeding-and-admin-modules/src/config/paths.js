// @ts-check
// src/config/paths.js
// Shared paths. Kept out of the Playwright config so a spec can import the
// storage-state path without pulling the whole config in.

const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

module.exports = {
  ROOT,
  STORAGE_STATE: path.join(ROOT, 'playwright', '.auth', 'stocktake.json'),
  REPORTS_DIR: path.join(ROOT, 'reports'),
};
