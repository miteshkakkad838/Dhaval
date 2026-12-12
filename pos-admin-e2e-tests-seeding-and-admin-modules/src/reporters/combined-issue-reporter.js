// @ts-check
// src/reporters/combined-issue-reporter.js
//
// Combined issue reporter.
//
// ONE issue count across all nine modules, written to reports/ as Markdown for
// humans, JSON for CI gating and CSV for Notion, and printed to the console at
// the end of the run.
//
// It reads the annotations that `meta()` attaches — module, caseId, severity —
// so grouping never depends on parsing a test title.
//
// The one judgement it makes: a failure whose error mentions
// SELECTOR_NOT_CONFIGURED or DATA_NOT_CONFIGURED is a *scaffold* problem, not a
// product defect. Both are counted as issues (they are real work), but they are
// separated in every table, because "the suite is not finished" and "the app is
// broken" are different conversations — and P4 asks for exactly that split.

const fs = require('fs');
const path = require('path');

/**
 * @typedef {'defect'|'selector'|'data'|'blocked'|'environment'} Kind
 * @typedef {'passed'|'failed'|'flaky'|'skipped'|'fixme'|'notRun'} Outcome
 *
 * @typedef {object} Row
 * @property {string} caseId
 * @property {string} module
 * @property {string} severity
 * @property {string} priority
 * @property {string} title
 * @property {Outcome} outcome
 * @property {Kind|null} kind
 * @property {string} firstLine
 * @property {string} file
 * @property {number} durationMs
 * @property {string} openQuestion
 * @property {string} assumes
 * @property {string[]} tags
 * @property {number} retries
 */

const SELECTOR_MARKER = 'SELECTOR_NOT_CONFIGURED';
const DATA_MARKER = 'DATA_NOT_CONFIGURED';
const ACCOUNT_MARKER = 'ACCOUNT_NOT_CONFIGURED';

/**
 * Navigation- and transport-level failures. Deliberately narrow: an element
 * timeout, a failed assertion or an HTTP error status the app returned are all
 * still defects. Only "the page or the browser itself never showed up" counts.
 */
const ENVIRONMENT_PATTERNS = [
  /page\.goto: Timeout \d+ms exceeded/,
  /page\.goto: net::ERR_/,
  /net::ERR_(CONNECTION|NAME_NOT_RESOLVED|TIMED_OUT|INTERNET_DISCONNECTED|NETWORK_CHANGED|NETWORK_IO_SUSPENDED)/,
  /while setting up "(context|page|browser)"/,
  /Target page, context or browser has been closed/,
  /browserType\.launch:/,
];

const MODULE_ORDER = [
  'M1-Floor',
  'M2-Aisle',
  'M3-Shelf',
  'M4-Bin',
  'M5-DeepLevel',
  'M6-Products',
  'M7-StockTake',
  'M8-Negative',
  'M9-Integrity',
];

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low'];

/**
 * @param {import('@playwright/test/reporter').TestCase} test
 * @param {string} type
 */
function annotation(test, type) {
  const found = test.annotations.find((a) => a.type === type);
  return found && found.description ? found.description.trim() : '';
}

/** @param {string} text */
function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\[[0-9;]*m/g, '');
}

/**
 * The first meaningful line of the failure — what goes in the defect table.
 * @param {import('@playwright/test/reporter').TestResult} result
 */
function firstLineOf(result) {
  const error = result.errors[0] || result.error;
  const raw = (error && (error.message || error.stack)) || '';
  if (!raw && result.status === 'timedOut') return `Timed out after ${result.duration}ms`;
  const lines = stripAnsi(raw)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const meaningful = lines.find((l) => !l.startsWith('at ')) || '';

  // "TimeoutError: locator.click: Timeout 15000ms exceeded" names no control,
  // and "expect(locator).toBeVisible() failed" names no expectation — and those
  // two lines are most of what a live run produces. Append the locator that was
  // waited on, so the defect table says *which* control, not just *that* one.
  const waited = lines.find((l) => /waiting for (locator|getBy)/.test(l));
  const needsContext = /Timeout|expect\(locator\)/.test(meaningful);
  const suffix = needsContext && waited
    ? ` — ${waited.replace(/^-\s*/, '').replace(/^waiting for /, 'waiting for ')}`
    : '';
  // Where in the spec it failed — a timeout inside a shared helper is otherwise
  // indistinguishable from one in the step the case is actually about.
  const location = error && error.location;
  const where = location ? ` (${path.basename(location.file)}:${location.line})` : '';

  return `${meaningful}${suffix}${where}`.slice(0, 400);
}

/**
 * @param {string} text
 * @returns {Kind}
 */
function classify(text) {
  if (text.includes(SELECTOR_MARKER)) return 'selector';
  if (text.includes(DATA_MARKER)) return 'data';
  // A case that cannot run because its login does not exist yet is blocked
  // work, not a product defect — TEST_PLAN.md R4.
  if (text.includes(ACCOUNT_MARKER)) return 'blocked';
  // The page never arrived, the connection dropped, or the browser died. Those
  // say the QA server or the runner was unavailable, not that a feature is
  // wrong — P4 full run 1 had 50 of 62 "defects" of exactly this shape during a
  // server slowdown. Filed separately and shown prominently; never passed.
  if (ENVIRONMENT_PATTERNS.some((pattern) => pattern.test(text))) return 'environment';
  return 'defect';
}

/** @param {string|number} value */
function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {number} part
 * @param {number} whole
 */
function pct(part, whole) {
  if (whole === 0) return '0.0%';
  return `${((part / whole) * 100).toFixed(1)}%`;
}

/** @param {string} text */
function escapePipes(text) {
  return String(text || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

/** @typedef {import('@playwright/test/reporter').Reporter} PlaywrightReporter */

/** @implements {PlaywrightReporter} */
class CombinedIssueReporter {
  /** @param {{ outputDir?: string }} [options] */
  constructor(options = {}) {
    this.options = options;
    /** @type {Row[]} */
    this.rows = [];
    /** @type {string[]} */
    this.unannotated = [];
    this.outputDir = 'reports';
    this.startedAt = Date.now();
    this.rootDir = process.cwd();
  }

  printsToStdio() {
    return true;
  }

  /**
   * @param {import('@playwright/test/reporter').FullConfig} config
   * @param {import('@playwright/test/reporter').Suite} suite
   */
  onBegin(config, suite) {
    this.startedAt = Date.now();
    this.suite = suite;
    // config.rootDir is the testDir, so reports/ would land under
    // tests/stock-take/. Anchor on the config file's directory — the project
    // root — so reports/ is where the brief says it is.
    this.rootDir = config.configFile ? path.dirname(config.configFile) : process.cwd();
    this.outputDir = path.resolve(
      this.rootDir,
      process.env.ISSUE_REPORT_DIR || this.options.outputDir || 'reports',
    );
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  /**
   * @param {import('@playwright/test/reporter').TestCase} test
   * @param {import('@playwright/test/reporter').TestResult} result
   */
  onTestEnd(test, result) {
    const caseId = annotation(test, 'caseId');
    const module = annotation(test, 'module');

    if (!caseId || !module) {
      // Not fatal, but it must not pass unnoticed: an unannotated test cannot
      // appear in the combined count.
      this.unannotated.push(test.titlePath().filter(Boolean).join(' › '));
      if (test.expectedStatus === 'skipped' && result.status === 'skipped') return;
    }

    const isFixme =
      test.expectedStatus === 'skipped' && test.annotations.some((a) => a.type === 'fixme');

    /** @type {Outcome} */
    let outcome;
    if (isFixme) outcome = 'fixme';
    else if (result.status === 'skipped') outcome = 'skipped';
    else if (result.status === 'passed') outcome = result.retry > 0 ? 'flaky' : 'passed';
    else outcome = 'failed';

    const firstLine = outcome === 'failed' ? firstLineOf(result) : '';
    const errorText = result.errors.map((e) => e.message || e.stack || '').join('\n');

    this.rows.push({
      caseId: caseId || '(unannotated)',
      module: module || '(unassigned)',
      severity: annotation(test, 'severity') || 'unknown',
      priority: annotation(test, 'priority') || '',
      title: test.title,
      outcome,
      kind: outcome === 'failed' ? classify(`${firstLine}\n${errorText}`) : null,
      firstLine,
      file: path.relative(this.rootDir, test.location.file).replace(/\\/g, '/'),
      durationMs: result.duration,
      openQuestion: annotation(test, 'openQuestion'),
      assumes: annotation(test, 'assumes'),
      tags: test.tags || [],
      retries: result.retry,
    });
  }

  /** @param {import('@playwright/test/reporter').FullResult} result */
  onEnd(result) {
    // A test that failed then passed on retry is recorded once, as flaky.
    /** @type {Map<string, Row>} */
    const byCase = new Map();
    for (const row of this.rows) {
      const key = `${row.caseId}|${row.title}|${row.file}`;
      const existing = byCase.get(key);
      if (!existing) {
        byCase.set(key, row);
        continue;
      }
      if (existing.outcome === 'failed' && row.outcome === 'passed') {
        byCase.set(key, Object.assign({}, row, { outcome: /** @type {Outcome} */ ('flaky') }));
      } else if (row.retries >= existing.retries) {
        byCase.set(key, row);
      }
    }
    // Harness checks and the login setup carry no caseId. They are listed at the
    // bottom as unannotated, but they must not count toward the feature pass
    // rate — P4 full run 1 reported 16 passes of which 13 were exactly these.
    const rows = [...byCase.values()].filter((r) => r.caseId !== '(unannotated)');

    // Tests that never produced a result — most often because a project they
    // depend on failed. Playwright does not call onTestEnd for them, so without
    // this they vanish from the report entirely (P4 full run 1 lost all of M7
    // and M9 this way). They are not failures and not passes: they are listed.
    const seen = new Set(this.rows.map((r) => `${r.caseId}|${r.title}`));
    for (const test of this.suite ? this.suite.allTests() : []) {
      const caseId = annotation(test, 'caseId');
      if (!caseId || seen.has(`${caseId}|${test.title}`)) continue;
      if (test.results.length) continue;
      const isFixme = test.expectedStatus === 'skipped' && test.annotations.some((a) => a.type === 'fixme');
      rows.push({
        caseId,
        module: annotation(test, 'module') || '(unassigned)',
        severity: annotation(test, 'severity') || 'unknown',
        priority: annotation(test, 'priority') || '',
        title: test.title,
        outcome: isFixme ? 'fixme' : 'notRun',
        kind: null,
        firstLine: '',
        file: path.relative(this.rootDir, test.location.file).replace(/\\/g, '/'),
        durationMs: 0,
        openQuestion: annotation(test, 'openQuestion'),
        assumes: annotation(test, 'assumes'),
        tags: test.tags || [],
        retries: 0,
      });
    }

    // A run with no annotated cases at all (the harness) must not overwrite a
    // real feature report sitting in reports/.
    if (!rows.length) {
      process.stdout.write('\n  (no annotated cases in this run — reports/ left untouched)\n');
      return;
    }

    const summary = this.buildSummary(rows, result);
    fs.mkdirSync(this.outputDir, { recursive: true });
    fs.writeFileSync(path.join(this.outputDir, 'issue-summary.md'), this.markdown(summary), 'utf8');
    fs.writeFileSync(
      path.join(this.outputDir, 'issue-summary.json'),
      JSON.stringify(summary, null, 2),
      'utf8',
    );
    fs.writeFileSync(path.join(this.outputDir, 'defect-log.csv'), this.csv(summary), 'utf8');
    this.printConsole(summary);
  }

  /**
   * @param {Row[]} rows
   * @param {import('@playwright/test/reporter').FullResult} result
   */
  buildSummary(rows, result) {
    const failures = rows.filter((r) => r.outcome === 'failed');
    const passed = rows.filter((r) => r.outcome === 'passed');
    const flaky = rows.filter((r) => r.outcome === 'flaky');
    const fixmes = rows.filter((r) => r.outcome === 'fixme');
    const skipped = rows.filter((r) => r.outcome === 'skipped');
    const notRun = rows.filter((r) => r.outcome === 'notRun');
    const executed = rows.filter(
      (r) => r.outcome !== 'fixme' && r.outcome !== 'skipped' && r.outcome !== 'notRun',
    );

    const modules = [...new Set([...MODULE_ORDER, ...rows.map((r) => r.module)])]
      .filter((m) => rows.some((r) => r.module === m))
      .map((module) => {
        const inModule = rows.filter((r) => r.module === module);
        const moduleExecuted = inModule.filter(
          (r) => r.outcome !== 'fixme' && r.outcome !== 'skipped' && r.outcome !== 'notRun',
        );
        const moduleFailed = inModule.filter((r) => r.outcome === 'failed');
        const modulePassed = inModule.filter((r) => r.outcome === 'passed');
        return {
          module,
          total: inModule.length,
          executed: moduleExecuted.length,
          passed: modulePassed.length,
          failed: moduleFailed.length,
          flaky: inModule.filter((r) => r.outcome === 'flaky').length,
          fixme: inModule.filter((r) => r.outcome === 'fixme').length,
          skipped: inModule.filter((r) => r.outcome === 'skipped').length,
          notRun: inModule.filter((r) => r.outcome === 'notRun').length,
          defects: moduleFailed.filter((r) => r.kind === 'defect').length,
          selectorIssues: moduleFailed.filter((r) => r.kind === 'selector').length,
          dataIssues: moduleFailed.filter((r) => r.kind === 'data').length,
          blockedIssues: moduleFailed.filter((r) => r.kind === 'blocked').length,
          environmentIssues: moduleFailed.filter((r) => r.kind === 'environment').length,
          passRate: pct(modulePassed.length, moduleExecuted.length),
        };
      });

    const severities = SEVERITY_ORDER.map((severity) => {
      const inSeverity = rows.filter((r) => r.severity === severity);
      const failed = inSeverity.filter((r) => r.outcome === 'failed');
      return {
        severity,
        total: inSeverity.length,
        failed: failed.length,
        defects: failed.filter((r) => r.kind === 'defect').length,
        selectorIssues: failed.filter((r) => r.kind === 'selector').length,
        dataIssues: failed.filter((r) => r.kind === 'data').length,
        blockedIssues: failed.filter((r) => r.kind === 'blocked').length,
        environmentIssues: failed.filter((r) => r.kind === 'environment').length,
      };
    }).filter((s) => s.total > 0);

    /** @param {string} s */
    const severityRank = (s) => {
      const index = SEVERITY_ORDER.indexOf(s);
      return index === -1 ? SEVERITY_ORDER.length : index;
    };

    const defects = [...failures].sort(
      (a, b) =>
        severityRank(a.severity) - severityRank(b.severity) ||
        a.module.localeCompare(b.module) ||
        a.caseId.localeCompare(b.caseId),
    );

    return {
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - this.startedAt,
      runStatus: result.status,
      combinedIssues: failures.length,
      productDefects: failures.filter((r) => r.kind === 'defect').length,
      selectorIssues: failures.filter((r) => r.kind === 'selector').length,
      dataIssues: failures.filter((r) => r.kind === 'data').length,
      blockedIssues: failures.filter((r) => r.kind === 'blocked').length,
      environmentIssues: failures.filter((r) => r.kind === 'environment').length,
      totals: {
        cases: rows.length,
        executed: executed.length,
        passed: passed.length,
        failed: failures.length,
        flaky: flaky.length,
        fixme: fixmes.length,
        skipped: skipped.length,
        notRun: notRun.length,
      },
      passRate: pct(passed.length, executed.length),
      criticalFailures: failures.filter((r) => r.severity === 'critical').length,
      highFailures: failures.filter((r) => r.severity === 'high').length,
      modules,
      severities,
      defects,
      openQuestions: fixmes.map((r) => ({
        caseId: r.caseId,
        module: r.module,
        openQuestion: r.openQuestion,
        assumes: r.assumes,
        title: r.title,
      })),
      unannotatedTests: this.unannotated,
    };
  }

  /** @param {ReturnType<CombinedIssueReporter['buildSummary']>} s */
  markdown(s) {
    const lines = [];
    lines.push('# Enhanced Stock Take — Combined Issue Report');
    lines.push('');
    lines.push(`# COMBINED ISSUES FOUND: ${s.combinedIssues}`);
    lines.push('');
    lines.push(
      `Of which **${s.productDefects} product defect(s)**, ` +
        `**${s.selectorIssues} unconfigured selector(s)**, ` +
        `**${s.dataIssues} unconfigured test data value(s)**, ` +
        `**${s.blockedIssues} blocked on a missing account**, ` +
        `**${s.environmentIssues} environment failure(s)** (page or browser never arrived).`,
    );
    lines.push('');
    lines.push(`- Generated: ${s.generatedAt}`);
    lines.push(`- Duration: ${(s.durationMs / 1000).toFixed(1)}s · run status: \`${s.runStatus}\``);
    lines.push(
      `- Cases: ${s.totals.cases} (executed ${s.totals.executed}, ` +
        `fixme/open-question ${s.totals.fixme}, skipped ${s.totals.skipped}, **did not run ${s.totals.notRun}**)`,
    );
    lines.push(`- **Pass rate: ${s.passRate}** (${s.totals.passed}/${s.totals.executed} executed)`);
    lines.push(`- Failures at critical severity: ${s.criticalFailures} · high: ${s.highFailures}`);
    lines.push('');
    lines.push(
      s.criticalFailures + s.highFailures === 0
        ? '> Release gate: **no critical or high failures**.'
        : `> Release gate: **BLOCKED** — ${s.criticalFailures} critical and ${s.highFailures} high failure(s).`,
    );
    lines.push('');

    lines.push('## By module');
    lines.push('');
    lines.push(
      '| Module | Cases | Passed | Failed | Defects | Selector | Data | Blocked | Environment | Flaky | Fixme | Pass rate |',
    );
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const m of s.modules) {
      lines.push(
        `| ${m.module} | ${m.total} | ${m.passed} | ${m.failed} | ${m.defects} | ` +
          `${m.selectorIssues} | ${m.dataIssues} | ${m.blockedIssues} | ${m.environmentIssues} | ${m.flaky} | ${m.fixme} | ${m.passRate} |`,
      );
    }
    lines.push('');

    lines.push('## By severity');
    lines.push('');
    lines.push('| Severity | Cases | Failed | Defects | Selector | Data | Blocked | Environment |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const sev of s.severities) {
      lines.push(
        `| ${sev.severity} | ${sev.total} | ${sev.failed} | ${sev.defects} | ` +
          `${sev.selectorIssues} | ${sev.dataIssues} | ${sev.blockedIssues} | ${sev.environmentIssues} |`,
      );
    }
    lines.push('');

    lines.push('## Defect detail');
    lines.push('');
    if (s.defects.length === 0) {
      lines.push('No failures in this run.');
    } else {
      lines.push('| Case ID | Module | Severity | Kind | Title | First line of failure |');
      lines.push('| --- | --- | --- | --- | --- | --- |');
      for (const d of s.defects) {
        lines.push(
          `| ${d.caseId} | ${d.module} | ${d.severity} | ${d.kind} | ` +
            `${escapePipes(d.title)} | ${escapePipes(d.firstLine)} |`,
        );
      }
    }
    lines.push('');

    if (s.openQuestions.length) {
      lines.push('## Open questions awaiting Product (test.fixme)');
      lines.push('');
      lines.push('| Case ID | Module | OQ | Assumption the test encodes |');
      lines.push('| --- | --- | --- | --- |');
      for (const q of s.openQuestions) {
        lines.push(
          `| ${q.caseId} | ${q.module} | ${q.openQuestion || '—'} | ${escapePipes(q.assumes)} |`,
        );
      }
      lines.push('');
    }

    if (s.unannotatedTests.length) {
      lines.push('## ⚠ Tests missing meta() annotations');
      lines.push('');
      lines.push('These are invisible to the combined count until they use `meta()`:');
      lines.push('');
      for (const t of s.unannotatedTests) lines.push(`- ${t}`);
      lines.push('');
    }

    return lines.join('\n');
  }

  /** @param {ReturnType<CombinedIssueReporter['buildSummary']>} s */
  csv(s) {
    const header = [
      'Case ID',
      'Module',
      'Severity',
      'Priority',
      'Kind',
      'Title',
      'Failure',
      'Spec file',
      'Duration (s)',
      'Tags',
    ];
    const rows = s.defects.map((d) =>
      [
        d.caseId,
        d.module,
        d.severity,
        d.priority,
        d.kind || '',
        d.title,
        d.firstLine,
        d.file,
        (d.durationMs / 1000).toFixed(1),
        d.tags.join(' '),
      ]
        .map(csvCell)
        .join(','),
    );
    return [header.map(csvCell).join(','), ...rows].join('\n') + '\n';
  }

  /** @param {ReturnType<CombinedIssueReporter['buildSummary']>} s */
  printConsole(s) {
    const line = '─'.repeat(64);
    const out = ['', line, `  COMBINED ISSUES FOUND: ${s.combinedIssues}`, line];
    out.push(
      `  product defects: ${s.productDefects}   ` +
        `unconfigured selectors: ${s.selectorIssues}   ` +
        `unconfigured data: ${s.dataIssues}   ` +
        `blocked: ${s.blockedIssues}   environment: ${s.environmentIssues}`,
    );
    out.push(
      `  pass rate: ${s.passRate}  (${s.totals.passed}/${s.totals.executed} executed, ` +
        `${s.totals.fixme} fixme, ${s.totals.flaky} flaky, ${s.totals.notRun} did not run)`,
    );
    out.push('');
    out.push('  Module          Cases  Pass  Fail  Defect  Selector  Data  Blkd  Env  Fixme  NotRun');
    for (const m of s.modules) {
      out.push(
        `  ${m.module.padEnd(15)} ${String(m.total).padStart(4)}  ` +
          `${String(m.passed).padStart(4)}  ${String(m.failed).padStart(4)}  ` +
          `${String(m.defects).padStart(6)}  ${String(m.selectorIssues).padStart(8)}  ` +
          `${String(m.dataIssues).padStart(4)}  ${String(m.blockedIssues).padStart(4)}  ` +
          `${String(m.environmentIssues).padStart(3)}  ` +
          `${String(m.fixme).padStart(5)}  ${String(m.notRun).padStart(6)}`,
      );
    }
    out.push('');
    if (s.environmentIssues) {
      out.push(`  ⚠ ${s.environmentIssues} failure(s) were environmental — this run cannot be used to judge the release.`);
    }
    if (s.criticalFailures || s.highFailures) {
      out.push(`  ⛔ RELEASE GATE BLOCKED — ${s.criticalFailures} critical, ${s.highFailures} high`);
    } else if (s.combinedIssues === 0) {
      out.push('  ✅ No issues found.');
    } else {
      out.push('  ⚠ Issues found, none at critical or high severity.');
    }
    if (s.unannotatedTests.length) {
      out.push(`  ⚠ ${s.unannotatedTests.length} test(s) missing meta() — not in the count.`);
    }
    out.push('  reports/ → issue-summary.md · issue-summary.json · defect-log.csv');
    out.push(line, '');
    process.stdout.write(out.join('\n') + '\n');
  }
}

module.exports = CombinedIssueReporter;
