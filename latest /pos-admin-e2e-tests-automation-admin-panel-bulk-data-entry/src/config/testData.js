// @ts-check
// src/config/testData.js
//
// Test data and constants. The Deep Level matrix here is the single source of
// truth for M5 — TEST_PLAN.md §5 is its prose form.
//
// Catalogue values (UPCs, brands, categories, departments) are placeholders
// until P3. They go through `data()` for the same reason selectors go through
// `sel()`: an unfilled value must fail instantly and say so, not fail later as
// a mysterious empty result set.

const DATA_ERROR = 'DATA_NOT_CONFIGURED';
const TODO = 'TODO:';

/** @typedef {'floor'|'aisle'|'shelf'|'bin'} Level */
/** @typedef {'Floor'|'Aisle'|'Shelf'|'Bin'} DeepLevel */

/** @type {Level[]} */
const LEVELS = ['floor', 'aisle', 'shelf', 'bin'];

/**
 * @typedef {object} DeepLevelSpec
 * @property {DeepLevel} deepLevel  value chosen in the Manage Deep Level control
 * @property {Level[]} usable       levels creatable under a floor with this Deep Level
 * @property {Level[]} blocked      levels that must be refused at UI, route AND API
 * @property {Level} owner          the single level that owns product assignment
 * @property {Level[]} chain        floor down to the owning level, in creation order
 */

/**
 * DL-001…DL-009 assert every cell of this table. `owner` appearing exactly once
 * per row is the load-bearing claim of the whole feature.
 * @type {Record<Level, DeepLevelSpec>}
 */
const DEEP_LEVEL_MATRIX = {
  floor: {
    deepLevel: 'Floor',
    usable: [],
    blocked: ['aisle', 'shelf', 'bin'],
    owner: 'floor',
    chain: ['floor'],
  },
  aisle: {
    deepLevel: 'Aisle',
    usable: ['aisle'],
    blocked: ['shelf', 'bin'],
    owner: 'aisle',
    chain: ['floor', 'aisle'],
  },
  shelf: {
    deepLevel: 'Shelf',
    usable: ['aisle', 'shelf'],
    blocked: ['bin'],
    owner: 'shelf',
    chain: ['floor', 'aisle', 'shelf'],
  },
  bin: {
    deepLevel: 'Bin',
    usable: ['aisle', 'shelf', 'bin'],
    blocked: [],
    owner: 'bin',
    chain: ['floor', 'aisle', 'shelf', 'bin'],
  },
};

/** Parent level of each child level. Floor has none. @type {Record<Level, Level|null>} */
const PARENT_OF = {
  floor: null,
  aisle: 'floor',
  shelf: 'aisle',
  bin: 'shelf',
};

/**
 * Runtime guard replacing the TypeScript `Level` union: a bad level string is
 * now caught at the point of use with a readable message.
 * @param {string} level
 * @returns {Level}
 */
function assertLevel(level) {
  if (!LEVELS.includes(/** @type {Level} */ (level))) {
    throw new Error(`Unknown sublocation level "${level}". Expected one of: ${LEVELS.join(', ')}.`);
  }
  return /** @type {Level} */ (level);
}

const STATUS = { active: 'Active', inactive: 'Inactive' };

/**
 * Match a status cell exactly, ignoring case. The four list screens are meant
 * to be identical, but Floors renders "Active" while Bins renders "ACTIVE"
 * (P3 finding F7, logged as a low UI inconsistency). The business fact under
 * test is the status value, so casing does not decide it — but "Inactive" can
 * still never pass for "Active", because the match is anchored.
 * @param {string} status
 */
function statusIs(status) {
  return new RegExp(`^\\s*${status}\\s*$`, 'i');
}

/**
 * Field limits. OQ-14 — these numbers are assumptions, but the *behaviour*
 * (accept max, reject max+1, never a 500) holds whatever they are, which is why
 * the boundary cases are not fixme'd. Correct these in P3 and eight tests
 * follow automatically.
 */
const LIMITS = {
  name: 100,
  code: 20,
  description: 500,
  /** NEG-005: must produce a 4xx, never a 500. */
  oversizeText: 10000,
  /** PA-006 performance file. */
  perfUploadRows: 5000,
  /** PA-006 budget, ms. */
  perfUploadBudgetMs: 120000,
  /** NEG-015 upload size guard, MB. */
  oversizeFileMb: 10,
  /** OQ-12: decimal places accepted for a weighted item. */
  weightedDecimals: 3,
};

/** NEG-001…NEG-005, NEG-013, NEG-014. Stored as text, never executed. */
const PAYLOADS = {
  xss: `<script>alert('AT-XSS')</script>`,
  xssImg: `<img src=x onerror="alert('AT-XSS-IMG')">`,
  sqli: `AT'; DROP TABLE floors;--`,
  sqliOr: `AT' OR '1'='1`,
  templateInjection: '{{7*7}}',
  unicodeCjk: 'AT-测试货架',
  unicodeRtl: 'AT-رف-اختبار',
  emoji: 'AT-Bin 📦',
  whitespaceOnly: '   ',
  leadingTrailing: '  AT-Trim Me  ',
  codeWithSpace: 'AT CODE',
  codeWithSlash: 'AT/CODE',
  codeWithUnicode: 'AT-代码',
  codeLeadingDash: '-ATCODE',
  pathTraversalFilename: '../../etc/passwd.xlsx',
  hugeNumber: '999999999999',
  scientificNumber: '1e9',
  negativeQty: '-5',
};

/** @param {number} [length] */
function longText(length = LIMITS.oversizeText) {
  return 'A'.repeat(length);
}

/** A dialog must never fire; NEG-001 listens for this string. */
const XSS_MARKER = 'AT-XSS';

// ── catalogue data — filled in P3 ───────────────────────────────────────────

/**
 * Every value below is a placeholder. `data()` throws if one is still unfilled.
 *
 * The trio that matters most is brandAndCategoryProduct / brandOnlyProduct /
 * categoryOnlyProduct: OQ-1 (AND vs OR) is only decidable with a product inside
 * both the brand and the category, plus products in each that the other does
 * not contain. Without them PA-012 cannot tell an intersection from a union.
 */
const CATALOGUE = {
  /** PA-001: 5 known-good UPCs that exist at LOCATION_A. */
  validUpcs: ['TODO: UPC 1', 'TODO: UPC 2', 'TODO: UPC 3', 'TODO: UPC 4', 'TODO: UPC 5'],
  /** PA-002: UPCs guaranteed not to exist. Safe to hard-code. */
  unknownUpcs: ['0000000000001', '0000000000002'],
  /** PA-008/PA-009: brands with known active product counts. */
  brandA: 'TODO: brand name with >= 3 active products',
  brandB: 'TODO: a second, disjoint brand name',
  /** PA-010 / PA-011. */
  category: 'TODO: category name with a known product count',
  department: 'TODO: department name with a known product count',
  /** PA-012 (OQ-1): must be in brandA AND category. */
  brandAndCategoryProduct: 'TODO: product in both brandA and the category above',
  /** PA-012 (OQ-1): in brandA but NOT the category — present under OR, absent under AND. */
  brandOnlyProduct: 'TODO: product in brandA but not in the category',
  /** PA-012 (OQ-1): in the category but NOT brandA. */
  categoryOnlyProduct: 'TODO: product in the category but not in brandA',
  /** PA-018 (OQ-13). */
  inactiveProduct: 'TODO: an inactive product belonging to brandA',
  /** STK-012 (OQ-12). */
  weightedProduct: 'TODO: a weighted / decimal-UOM product',
  /** STK-012: rejects decimals. */
  eachProduct: 'TODO: an each-UOM product',
  /** STK-017 (OQ-4): stocked at LOCATION_A, assigned to no sublocation. */
  unassignedProduct: 'TODO: product with stock but no sublocation',
  /** PA-017: matches nothing. */
  emptyBrand: 'TODO: a brand with no active products',
};

/** Expected counts, filled in P3 alongside the names above. */
const CATALOGUE_COUNTS = {
  brandAProducts: -1,
  brandBProducts: -1,
  categoryProducts: -1,
  departmentProducts: -1,
};

/**
 * Guard for catalogue values, mirroring `sel()`. Use at the point of use so an
 * unfilled value fails the test that needs it, with the reason, and not some
 * unrelated assertion three steps later.
 *
 * @param {string} label
 * @param {string} value
 * @returns {string}
 */
function data(label, value) {
  if (typeof value !== 'string') {
    throw new Error(`${DATA_ERROR}: ${label} is missing from CATALOGUE in src/config/testData.js.`);
  }
  if (value.startsWith(TODO)) {
    throw new Error(
      `${DATA_ERROR}: ${label} is still a placeholder.\n` +
        `  Expected: ${value.slice(TODO.length).trim()}\n` +
        `  Fix: set it in src/config/testData.js (phase P3).`,
    );
  }
  return value;
}

/**
 * @param {string} label
 * @param {readonly string[]} values
 */
function dataList(label, values) {
  return values.map((v, i) => data(`${label}[${i}]`, v));
}

/**
 * @param {string} label
 * @param {number} value
 */
function count(label, value) {
  if (typeof value !== 'number' || value < 0) {
    throw new Error(
      `${DATA_ERROR}: ${label} is not set (still -1).\n` +
        `  Fix: record the real count in CATALOGUE_COUNTS in src/config/testData.js (phase P3).`,
    );
  }
  return value;
}

/** Everything still unfilled — printed by the harness spec and global.setup. */
function pendingCatalogue() {
  const pending = [];
  for (const [key, value] of Object.entries(CATALOGUE)) {
    if (Array.isArray(value)) {
      value.forEach((v, i) => {
        if (String(v).startsWith(TODO)) pending.push(`${key}[${i}]`);
      });
    } else if (String(value).startsWith(TODO)) {
      pending.push(key);
    }
  }
  for (const [key, value] of Object.entries(CATALOGUE_COUNTS)) {
    if (value < 0) pending.push(key);
  }
  return pending;
}

// ── environment ─────────────────────────────────────────────────────────────

/**
 * @param {string} name
 * @param {string} [fallback]
 */
function env(name, fallback = '') {
  return process.env[name] || fallback;
}

const ENV = {
  baseUrl: env('BASE_URL', 'https://posqa.artisanscloud.com.my'),
  username: env('POS_USERNAME'),
  password: env('POS_PASSWORD'),
  /** STK-016, NEG-016. */
  secondUsername: env('SECOND_USERNAME'),
  secondPassword: env('SECOND_PASSWORD'),
  /** STK-020. */
  readonlyUsername: env('READONLY_USERNAME'),
  readonlyPassword: env('READONLY_PASSWORD'),
  /** NEG-010. */
  nopermUsername: env('NOPERM_USERNAME'),
  nopermPassword: env('NOPERM_PASSWORD'),
  // Exact option text from the Location picker. A bare "Bengaluru" matches two
  // stores (Experience Store and South Distribution Center), so the picker
  // would silently choose whichever sorts first.
  locationA: env('LOCATION_A', 'Brandelier Flagship Store – Mumbai'),
  locationB: env('LOCATION_B', 'Brandelier Flagship Store – Delhi'),
};

/**
 * Accounts that may not exist yet — the @needs-account cases check this.
 * @param {'second'|'readonly'|'noperm'} kind
 */
function hasAccount(kind) {
  const map = {
    second: [ENV.secondUsername, ENV.secondPassword],
    readonly: [ENV.readonlyUsername, ENV.readonlyPassword],
    noperm: [ENV.nopermUsername, ENV.nopermPassword],
  };
  return (map[kind] || []).every((v) => Boolean(v && v.length));
}

const ACCOUNT_ERROR = 'ACCOUNT_NOT_CONFIGURED';

/**
 * Fail a @needs-account case loudly and specifically when its login does not
 * exist yet. Not a skip: a case that cannot run is blocked work, and blocked
 * work belongs in the report. The reporter reads this marker and files it as
 * "blocked" rather than as a product defect.
 * @param {'second'|'readonly'|'noperm'} kind
 */
function requireAccount(kind) {
  if (!hasAccount(kind)) {
    const vars = {
      second: 'SECOND_USERNAME / SECOND_PASSWORD',
      readonly: 'READONLY_USERNAME / READONLY_PASSWORD',
      noperm: 'NOPERM_USERNAME / NOPERM_PASSWORD',
    };
    throw new Error(
      `${ACCOUNT_ERROR}: no ${kind} account is configured.\n` +
        `  This case cannot run until ${vars[kind]} are set in .env.\n` +
        `  Blocked on the QA Lead provisioning the account (TEST_PLAN.md §7).`,
    );
  }
  return {
    username: kind === 'second' ? ENV.secondUsername : kind === 'readonly' ? ENV.readonlyUsername : ENV.nopermUsername,
    password: kind === 'second' ? ENV.secondPassword : kind === 'readonly' ? ENV.readonlyPassword : ENV.nopermPassword,
  };
}

/** Small, deliberate variances — R6: these run against real QA inventory. */
const VARIANCE = { under: -3, over: 3, exact: 0 };

module.exports = {
  DATA_ERROR,
  LEVELS,
  DEEP_LEVEL_MATRIX,
  PARENT_OF,
  assertLevel,
  STATUS,
  statusIs,
  LIMITS,
  PAYLOADS,
  longText,
  XSS_MARKER,
  CATALOGUE,
  CATALOGUE_COUNTS,
  data,
  dataList,
  count,
  pendingCatalogue,
  ENV,
  hasAccount,
  requireAccount,
  ACCOUNT_ERROR,
  VARIANCE,
};
