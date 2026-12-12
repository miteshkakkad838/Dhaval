// @ts-check
// src/utils/dataFactory.js
//
// Unique test data. Every record this suite creates is prefixed `AT-` so
// automation debris is greppable and safely bulk-deletable in QA.
//
// Uniqueness comes from a per-process run token plus a monotonic counter, not
// from Date.now() alone: two workers starting in the same millisecond would
// otherwise collide on a Code and turn a passing test into a false duplicate
// failure.

const { LIMITS, assertLevel } = require('../config/testData');

/**
 * @typedef {object} SublocationData
 * @property {string} name
 * @property {string} code
 * @property {string} description
 */

const PREFIX = 'AT';

/** Short, uppercase, collision-resistant token, unique per worker process. */
const RUN_TOKEN = (() => {
  const rand = Math.random().toString(36).slice(2, 6);
  const pid = String(process.pid).slice(-3);
  return `${rand}${pid}`.toUpperCase().slice(0, 6);
})();

let counter = 0;
function next() {
  counter += 1;
  return String(counter).padStart(3, '0');
}

const LEVEL_TAG = {
  floor: 'FLR',
  aisle: 'AIS',
  shelf: 'SHF',
  bin: 'BIN',
};

class DataFactory {
  constructor() {
    this.runToken = RUN_TOKEN;
  }

  /**
   * e.g. AT-FLR-K7Q2X1-014 — sorts, greps and reads cleanly in the UI.
   * @param {import('../config/testData').Level} level
   */
  name(level) {
    return `${PREFIX}-${LEVEL_TAG[assertLevel(level)]}-${RUN_TOKEN}-${next()}`;
  }

  /**
   * Codes are short and constrained (OQ-14); keep well inside the limit.
   * @param {import('../config/testData').Level} level
   */
  code(level) {
    const candidate = `${PREFIX}${LEVEL_TAG[assertLevel(level)]}${RUN_TOKEN}${next()}`;
    return candidate.slice(0, LIMITS.code);
  }

  /** @param {string} [note] */
  description(note = '') {
    return `${PREFIX} automated test data ${RUN_TOKEN}${note ? ` — ${note}` : ''}`;
  }

  /**
   * A complete field set for any of the four sublocation screens.
   * @param {import('../config/testData').Level} level
   * @param {Partial<SublocationData>} [overrides]
   * @returns {SublocationData}
   */
  sublocation(level, overrides = {}) {
    return Object.assign(
      {
        name: this.name(level),
        code: this.code(level),
        description: this.description(level),
      },
      overrides,
    );
  }

  stockTakeName() {
    return `${PREFIX}-STK-${RUN_TOKEN}-${next()}`;
  }

  /**
   * A string of exactly `length` characters that still starts with AT-.
   * @param {number} length
   */
  ofLength(length) {
    const head = `${PREFIX}-`;
    if (length <= head.length) return 'A'.repeat(length);
    return head + 'x'.repeat(length - head.length);
  }

  /**
   * Unique but deliberately unsafe — for the injection cases.
   * @param {string} payload
   */
  payloadName(payload) {
    return `${PREFIX}-${RUN_TOKEN}-${next()}-${payload}`;
  }

  /**
   * Temp file path for generated upload fixtures.
   * @param {string} kind
   * @param {string} [ext]
   */
  uploadFileName(kind, ext = 'xlsx') {
    return `${PREFIX}-upc-${kind}-${RUN_TOKEN}-${next()}.${ext}`;
  }
}

const factory = new DataFactory();

/**
 * True for anything this suite created — used by best-effort cleanup.
 * @param {string} value
 */
function isAutomationRecord(value) {
  return String(value).trim().startsWith(`${PREFIX}-`);
}

module.exports = { DataFactory, factory, isAutomationRecord, RUN_TOKEN };
