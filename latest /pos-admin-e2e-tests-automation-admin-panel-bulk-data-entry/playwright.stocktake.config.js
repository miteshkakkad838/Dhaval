// @ts-check
// playwright.stocktake.config.js
//
// Playwright config for the Enhanced Stock Take suite.
//
// Deliberately separate from the repo's existing `playwright.config.js`: that
// config points at `./tests` with testMatch `**/*.spec.{js,ts}` and would run
// these specs without the storage state, projects or reporter they need.
// See TEST_PLAN.md §8 (ASM-1).

const { defineConfig, devices } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');
const { STORAGE_STATE } = require('./src/config/paths');

dotenv.config({ path: path.resolve(__dirname, '.env') });

/** Specs that only read/create setup data — safe to run fully parallel. */
const CONFIG_SPECS = [
  '01-floor.spec.js',
  '02-aisle.spec.js',
  '03-shelf.spec.js',
  '04-bin.spec.js',
  '05-deep-level.spec.js',
  '06-products.spec.js',
  '08-negative.spec.js',
];

/** Specs that move real inventory — serial, one worker, never beside the rest. */
const EXECUTION_SPECS = ['07-stock-take.spec.js', '09-data-integrity.spec.js'];

module.exports = defineConfig({
  testDir: './tests/stock-take',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Two workers. Every test drives a shared QA server through a real Chromium,
  // and on a 6 GB workstation four parallel browsers ran the machine out of
  // memory (P4 full run 1: page crashes, 500 MB free). 180s covers a full
  // Bin-deep chain plus assertions. Raise both on a CI runner with headroom.
  workers: Number(process.env.PW_WORKERS) || 2,
  timeout: 180000,
  expect: { timeout: 10000 },

  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report/stock-take', open: 'never' }],
    ['./src/reporters/combined-issue-reporter.js', { outputDir: 'reports' }],
  ],

  use: {
    baseURL: process.env.BASE_URL || 'https://posqa.artisanscloud.com.my',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15000,
    navigationTimeout: 30000,
  },

  projects: [
    {
      // Harness self-check: proves the scaffold works without touching the app.
      // No dependency on `setup`, so it runs with no credentials. Not part of a
      // normal run — select it explicitly with --project=harness.
      name: 'harness',
      testMatch: '00-*.spec.js',
    },
    {
      name: 'setup',
      testMatch: 'global.setup.js',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'config',
      testMatch: CONFIG_SPECS,
      use: { ...devices['Desktop Chrome'], storageState: STORAGE_STATE },
      dependencies: ['setup'],
      fullyParallel: true,
    },
    {
      // 07 and 09 mutate real inventory. They wait for `config` to finish so a
      // setup spec can never delete a sublocation out from under a running
      // count. Run them alone with:  --project=execution --no-deps --workers=1
      //
      // Playwright has no per-project `workers` option, so single-worker
      // execution is enforced two ways: `fullyParallel: false` here plus
      // `test.describe.configure({ mode: 'serial' })` inside both specs, and
      // the `st:execution` npm script passes --workers=1.
      name: 'execution',
      testMatch: EXECUTION_SPECS,
      use: { ...devices['Desktop Chrome'], storageState: STORAGE_STATE },
      dependencies: ['config'],
      fullyParallel: false,
      retries: 0, // a half-finalised stock take must never be retried blindly
    },
  ],
});
