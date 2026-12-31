// Runs the tests that a pull request adds or changes many times, to find one that is not steady
// before it is merged. One red repeat makes the whole thing red; nothing is ever tried again.
// Usage: node scripts/stress-tests.mjs <base commit> --part=<part>/<parts> | --part=browser
//   [--list: only print the tests of this part, and write `count=<number>` to GITHUB_OUTPUT]
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, posix, relative, resolve } from 'node:path';
import { run as runNodeTests } from 'node:test';

const AIM = 20;
const BUDGET_MS = 12 * 60_000;
// A helper can bring in hundreds of tests. They get this much of the time when the pull request
// changes tests too, so that those still get many repeats.
const HELPER_BUDGET_MS = 4 * 60_000;
const UNIT_TEST = /^(src|servers)\/.*\.test\.tsx?$/;
const BROWSER_TEST = /^e2e\/.*\.spec\.ts$/;
const SCRIPT_TEST = /^scripts\/.*\.test\.mjs$/;
const HELPER = /(^|\/)(__tests__|testing)\/|^src\/test\/|^e2e\//;
const CODE = /\.(ts|tsx|mjs)$/;
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g;

const isTest = (path) => [UNIT_TEST, BROWSER_TEST, SCRIPT_TEST].some((kind) => kind.test(path));

/** The file of the repo that an import names, or undefined for a package. */
function resolveImport(from, name, known) {
  let path;
  if (name.startsWith('@/')) path = `src/${name.slice(2)}`;
  else if (name.startsWith('.')) path = posix.join(posix.dirname(from), name);
  else return undefined;
  const endings = ['', '.ts', '.tsx', '.mjs', '/index.ts', '/index.tsx'];
  return endings.map((ending) => path + ending).find((file) => known.has(file));
}

/**
 * Picks the tests to repeat. `changed`: the files added or changed; `files`: every file of the
 * repo; `read(path)`: the text of one. A changed test helper brings in each test that imports it,
 * also through other helpers. `direct` are the tests that changed themselves, `viaHelper` the
 * others, `unused` the changed helpers that no test imports. A test that is gone is in no list.
 */
export function pickTests({ changed, files, read }) {
  const known = new Set(files);
  const direct = new Set(changed.filter((path) => isTest(path) && known.has(path)));
  const viaHelper = new Set();
  const helpers = changed.filter((path) => HELPER.test(path) && !isTest(path));
  const importers = new Map();
  if (helpers.length > 0) {
    for (const file of files) {
      if (!CODE.test(file) || !(isTest(file) || HELPER.test(file))) continue;
      for (const [, name] of read(file).matchAll(IMPORT)) {
        const target = resolveImport(file, name, known);
        if (target) importers.set(target, [...(importers.get(target) ?? []), file]);
      }
    }
  }
  const unused = [];
  for (const helper of helpers) {
    const seen = new Set([helper]);
    for (const file of seen) for (const importer of importers.get(file) ?? []) seen.add(importer);
    const found = [...seen].filter(isTest);
    if (found.length === 0) unused.push(helper);
    for (const test of found) if (!direct.has(test)) viaHelper.add(test);
  }
  return {
    direct: [...direct].sort(),
    viaHelper: [...viaHelper].sort(),
    unused: unused.sort(),
  };
}

/** The tests of one part: `browser` has every real-browser test, `2/3` a third of the others. */
export function testsOfPart(tests, part) {
  if (part === 'browser') return tests.filter((test) => BROWSER_TEST.test(test));
  const [, number, total] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(part) ?? [];
  if (number === undefined || Number(number) > Number(total)) {
    throw new Error(`bad --part ${JSON.stringify(part)}: use for example 2/3, or browser`);
  }
  return tests
    .filter((test) => !BROWSER_TEST.test(test))
    .filter((_, index) => index % Number(total) === Number(number) - 1);
}

/**
 * Repeats all tests of a part together, `aim` times or as often as fits in `budgetMs`, and at
 * least once. `run(copies)` runs them `copies` times side by side and returns the failures as
 * `{ test, message }`, one for each time that a test failed. A red repeat does not end the
 * others, so the counts tell how often a test fails.
 */
export async function repeatTests({ run, aim, budgetMs, copies = 1, now = Date.now }) {
  const startedAt = now();
  const failed = new Map();
  let repeats = 0;
  let rounds = 0;
  while (repeats < aim) {
    const spent = now() - startedAt;
    if (rounds > 0 && spent + spent / rounds > budgetMs) break;
    const count = Math.min(copies, aim - repeats);
    for (const { test, message } of await run(count)) {
      const entry = failed.get(test) ?? { test, times: 0, message };
      entry.times += 1;
      failed.set(test, entry);
    }
    repeats += count;
    rounds += 1;
  }
  return { repeats, failed: [...failed.values()] };
}

/** Failures of one Vitest JSON report; a file that is not in it never ran, which is a failure. */
export function readUnitReport(report, tests, root) {
  const failures = [];
  const ran = new Set();
  for (const result of report.testResults) {
    const file = relative(root, result.name).replaceAll('\\', '/');
    ran.add(file);
    const red = result.assertionResults.filter(({ status }) => status === 'failed');
    for (const { fullName, failureMessages } of red) {
      failures.push({ test: `${file} > ${fullName}`, message: failureMessages?.[0] ?? '' });
    }
    if (result.status === 'failed' && red.length === 0) {
      failures.push({ test: file, message: result.message ?? '' });
    }
  }
  return [...failures, ...neverRan(tests, ran)];
}

/** The same for a Playwright JSON report. */
export function readBrowserReport(report, tests) {
  const failures = (report.errors ?? []).map(({ message }) => ({
    test: 'Playwright itself',
    message: message ?? '',
  }));
  const ran = new Set();
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const file = `e2e/${spec.file}`;
      ran.add(file);
      for (const { status, results } of spec.tests) {
        if (status === 'expected' || status === 'skipped') continue;
        const message = results.find(({ error }) => error)?.error.message ?? '';
        failures.push({ test: [file, ...titles, spec.title].join(' > '), message });
      }
    }
    for (const inner of suite.suites ?? []) visit(inner, [...titles, inner.title]);
  };
  for (const suite of report.suites) visit(suite, []);
  return [...failures, ...neverRan(tests, ran)];
}

function neverRan(tests, ran) {
  return tests
    .filter((test) => !ran.has(test))
    .map((test) => ({ test, message: 'This file never ran.' }));
}

/** Runs a tool that writes a JSON report; a red end that the report does not explain counts too. */
function runTool(args, env, reportPath, readReport) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const output = [];
    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => output.push(chunk));
    child.on('error', (error) => output.push(Buffer.from(error.message)));
    child.on('close', (code) => {
      let failures = [];
      let problem = code === 0 ? '' : `It ended with ${code}.`;
      try {
        failures = readReport(JSON.parse(readFileSync(reportPath, 'utf8')));
      } catch (error) {
        problem = `No report: ${error.message}`;
      }
      if (problem && failures.length === 0) {
        const text = Buffer.concat(output).toString().slice(-4000);
        failures.push({ test: 'The run itself', message: `${problem}\n${text}` });
      }
      done(failures);
    });
  });
}

async function runScriptTests(files) {
  const failures = [];
  for await (const { type, data } of runNodeTests({ files, concurrency: true })) {
    if (type !== 'test:fail' || data.details.error?.failureType === 'subtestsFailed') continue;
    const file = data.file ? `${relative(process.cwd(), data.file).replaceAll('\\', '/')} > ` : '';
    failures.push({ test: file + data.name, message: String(data.details.error?.cause ?? '') });
  }
  return failures;
}

/** Runs the tests `copies` times side by side, so that a few tests load the machine as in CI. */
async function runRound(tests, copies, folder, round) {
  const browser = tests.filter((test) => BROWSER_TEST.test(test));
  const unit = tests.filter((test) => UNIT_TEST.test(test));
  const scripts = tests.filter((test) => SCRIPT_TEST.test(test));
  if (browser.length > 0) {
    // One Playwright at a time, since its servers need their ports.
    const report = join(folder, `browser-${round}.json`);
    const cli = 'node_modules/@playwright/test/cli.js';
    const options = ['--reporter=json', '--retries=0', `--repeat-each=${copies}`];
    const env = { PLAYWRIGHT_JSON_OUTPUT_NAME: report };
    return runTool([cli, 'test', ...options, ...browser], env, report, (json) =>
      readBrowserReport(json, browser),
    );
  }
  const jobs = Array.from({ length: copies }, async (_, copy) => {
    const report = join(folder, `unit-${round}-${copy}.json`);
    const options = ['--reporter=json', `--outputFile=${report}`, '--retry=0'];
    const cli = 'node_modules/vitest/vitest.mjs';
    const read = (json) => readUnitReport(json, unit, process.cwd());
    return [
      ...(unit.length > 0
        ? await runTool([cli, 'run', ...options, ...unit], {}, report, read)
        : []),
      ...(scripts.length > 0 ? await runScriptTests(scripts) : []),
    ];
  });
  return (await Promise.all(jobs)).flat();
}

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]}: ${result.stderr || result.error}`);
  return result.stdout.split('\0').filter(Boolean);
}

async function main(args) {
  const base = args.find((arg) => !arg.startsWith('--'));
  const part = args.find((arg) => arg.startsWith('--part='))?.slice('--part='.length);
  if (!base || !part) throw new Error('give the base commit and --part');
  const { direct, viaHelper, unused } = pickTests({
    // Added or changed; a renamed file counts as added.
    changed: git('diff', '--name-only', '--no-renames', '--diff-filter=AMT', '-z', base, 'HEAD'),
    files: git('ls-files', '-z'),
    read: (path) => readFileSync(resolve(path), 'utf8'),
  });
  const groups = [
    { name: 'using a changed helper', tests: testsOfPart(viaHelper, part) },
    { name: 'added or changed', tests: testsOfPart(direct, part) },
  ];
  const count = groups[0].tests.length + groups[1].tests.length;
  console.log(
    `Test files added or changed: ${direct.length}; using a changed helper: ${viaHelper.length}; in this part: ${count}.`,
  );
  const gone = git('diff', '--name-only', '--no-renames', '--diff-filter=D', '-z', base, 'HEAD');
  for (const test of gone.filter(isTest)) {
    console.log(`Deleted or renamed away, so not repeated: ${test}`);
  }
  if (count === 0) console.log('Nothing to repeat in this part.');
  for (const helper of unused) {
    console.log(`Changed, but no test file imports it, so it brings in no test: ${helper}`);
  }
  if (args.includes('--list')) {
    for (const { name, tests } of groups)
      for (const test of tests) console.log(`  ${test} (${name})`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `count=${count}\n`);
    return true;
  }

  const both = groups.every(({ tests }) => tests.length > 0);
  const budgets = both ? [HELPER_BUDGET_MS, BUDGET_MS - HELPER_BUDGET_MS] : [BUDGET_MS, BUDGET_MS];
  let green = true;
  for (const [index, { name, tests }] of groups.entries()) {
    if (tests.length > 0 && !(await stressGroup(name, tests, budgets[index]))) green = false;
  }
  return green;
}

/** Repeats one group, prints how often each file ran and each red test; true when all is green. */
async function stressGroup(name, tests, budgetMs) {
  // As many side by side as keep every processor busy; Playwright takes half of them.
  const busy = Math.ceil(availableParallelism() / (BROWSER_TEST.test(tests[0]) ? 2 : 1));
  const folder = mkdtempSync(join(tmpdir(), 'exospine-stress-'));
  let round = 0;
  console.log(`\n${tests.length} test files ${name}:`);
  try {
    const { repeats, failed } = await repeatTests({
      aim: AIM,
      budgetMs,
      copies: Math.ceil(busy / tests.length),
      run: async (copies) => {
        round += 1;
        const startedAt = Date.now();
        const failures = await runRound(tests, copies, folder, round);
        const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
        console.log(
          `Round ${round}: ${copies} times each, ${failures.length} failures, ${seconds} s`,
        );
        return failures;
      },
    });
    console.log(`Repeats of each file (aim ${AIM}, as many as fit in ${budgetMs / 60_000} min):`);
    for (const test of tests) console.log(`  ${repeats} times  ${test}`);
    for (const { test, times, message } of failed) {
      console.log(`\nFAILED ${times} of ${repeats} times: ${test}\n${message}`);
    }
    console.log(failed.length > 0 ? '\nNot steady: see FAILED above.' : 'Every repeat passed.');
    return failed.length === 0;
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

if (import.meta.main) {
  process.exitCode = 1;
  if (await main(process.argv.slice(2))) process.exitCode = 0;
}
