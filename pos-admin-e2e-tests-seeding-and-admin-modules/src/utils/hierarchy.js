// @ts-check
// src/utils/hierarchy.js
//
// Builders for the sublocation hierarchies the specs need.
//
// Every test creates its own data, so nearly every spec starts by building a
// floor — or a whole floor → aisle → shelf → bin chain — of a given Deep Level.
// Doing that through one builder keeps the creation order honest: the chain is
// derived from DEEP_LEVEL_MATRIX, not hand-written per test, so a test can
// never accidentally build a shelf under an Aisle-deep floor and "pass".

const { DEEP_LEVEL_MATRIX, STATUS } = require('../config/testData');

/** @typedef {import('../config/testData').Level} Level */
/** @typedef {InstanceType<(typeof import('../fixtures/app'))['App']>} App */
/** @typedef {import('../utils/dataFactory').SublocationData} SublocationData */

/**
 * @typedef {object} Chain
 * @property {import('../config/testData').DeepLevelSpec} spec
 * @property {import('../config/testData').DeepLevel} deepLevel
 * @property {SublocationData} floor
 * @property {SublocationData} [aisle]
 * @property {SublocationData} [shelf]
 * @property {SublocationData} [bin]
 * @property {SublocationData} owner       the record that owns product assignment
 * @property {Level} ownerLevel
 */

/**
 * @param {App} app
 * @param {import('../config/testData').DeepLevel} deepLevel
 * @param {{ data?: Partial<SublocationData>, status?: string }} [options]
 * @returns {Promise<SublocationData>}
 */
async function createFloor(app, deepLevel, options = {}) {
  const data = app.data.sublocation('floor', options.data || {});
  await app.floors.create(data, {
    deepLevel,
    status: options.status || STATUS.active,
  });
  return data;
}

/**
 * @param {App} app
 * @param {Level} level
 * @param {string} parentName
 * @param {{ data?: Partial<SublocationData>, status?: string }} [options]
 * @returns {Promise<SublocationData>}
 */
async function createChild(app, level, parentName, options = {}) {
  const data = app.data.sublocation(level, options.data || {});
  await app.sub(level).create(data, {
    parentName,
    status: options.status || STATUS.active,
  });
  return data;
}

/**
 * Build a complete hierarchy for one Deep Level, down to the level that owns
 * product assignment.
 *
 * @param {App} app
 * @param {Level} deepLevelKey  'floor' | 'aisle' | 'shelf' | 'bin'
 * @param {Record<string, { data?: Partial<SublocationData>, status?: string }>} [perLevel]
 * @returns {Promise<Chain>}
 */
async function buildChain(app, deepLevelKey, perLevel = {}) {
  const spec = DEEP_LEVEL_MATRIX[deepLevelKey];
  const floor = await createFloor(app, spec.deepLevel, perLevel.floor);

  /** @type {any} */
  const chain = { spec, deepLevel: spec.deepLevel, floor };
  let parentName = floor.name;

  for (const level of spec.chain.slice(1)) {
    chain[level] = await createChild(app, level, parentName, perLevel[level]);
    parentName = chain[level].name;
  }

  chain.owner = chain[spec.owner];
  chain.ownerLevel = spec.owner;
  return /** @type {Chain} */ (chain);
}

/**
 * Open the record that owns product assignment for this chain — the only place
 * the assignment panel is allowed to appear.
 * @param {App} app
 * @param {Chain} chain
 */
async function openOwner(app, chain) {
  await app.sub(chain.ownerLevel).openEdit(chain.owner.name);
}

/**
 * Every level in the chain except the owner. DL-009 walks these and asserts the
 * assignment panel is absent from all of them.
 * @param {Chain} chain
 * @returns {{ level: Level, data: SublocationData }[]}
 */
function nonOwningLevels(chain) {
  return chain.spec.chain
    .filter((level) => level !== chain.ownerLevel)
    .map((level) => ({ level, data: /** @type {any} */ (chain)[level] }));
}

module.exports = { createFloor, createChild, buildChain, openOwner, nonOwningLevels };
