// Tests for stress-tests.mjs, run with `node --test scripts`. The worst fault is a bad
// test, or a file, that goes missing without a word. No real Vitest, Playwright or clock.
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { describe, it } from 'node:test';
import {
  pickTests,
  readBrowserReport,
  readUnitReport,
  repeatTests,
  testsOfPart,
} from './stress-tests.mjs';

/** Picks from a made-up repository: `{ path: text }`. Reading any other path fails. */
function pick(repository, changed) {
  const read = (path) => {
    if (!Object.hasOwn(repository, path)) throw new Error(`ENOENT ${path}`);
    return repository[path];
  };
  return pickTests({ changed, files: Object.keys(repository), read });
}

const none = { direct: [], viaHelper: [], unused: [] };
const HELPER = 'export const a = 1;\n';
const TEST = "import { it } from 'node:test';\n";
const imports = (from) => `import { a } from '${from}';\n`;

describe('pickTests: what a test is', () => {
  it('takes every changed test of each pattern, sorted', () => {
    const tests = [
      'src/a.test.ts',
      'src/deep/b.test.tsx',
      'src/x/__tests__/c.test.ts',
      'servers/s/src/d.test.ts',
      'servers/s/e.test.tsx',
      'e2e/f.spec.ts',
      'e2e/deep/g.spec.ts',
      'scripts/h.test.mjs',
      'scripts/deep/i.test.mjs',
    ];
    const repository = Object.fromEntries(tests.map((path) => [path, TEST]));
    assert.deepEqual(pick(repository, tests.toReversed()), {
      ...none,
      direct: [
        'e2e/deep/g.spec.ts',
        'e2e/f.spec.ts',
        'scripts/deep/i.test.mjs',
        'scripts/h.test.mjs',
        'servers/s/e.test.tsx',
        'servers/s/src/d.test.ts',
        'src/a.test.ts',
        'src/deep/b.test.tsx',
        'src/x/__tests__/c.test.ts',
      ],
    });
  });

  it('does not take near misses for tests', () => {
    const paths = ['src/x.spec.ts', 'src/y.test.js', 'scripts/x.mjs', 'e2e/x.test.ts'];
    const repository = Object.fromEntries(paths.map((path) => [path, TEST]));
    // The last one stands in e2e/, so it is a helper that nothing imports.
    assert.deepEqual(pick(repository, paths), { ...none, unused: ['e2e/x.test.ts'] });
  });

  it('gives three empty lists for nothing changed', () => {
    const repository = { 'src/a.test.ts': imports('./testing/h'), 'src/testing/h.ts': HELPER };
    assert.deepEqual(pick(repository, []), none);
  });
});

describe('pickTests: where a helper stands', () => {
  // [helper, a test that imports it, the import]
  const PLACES = [
    ['src/x/__tests__/h.ts', 'src/x/a.test.ts', './__tests__/h'],
    ['src/x/testing/h.ts', 'src/x/a.test.ts', './testing/h'],
    ['src/test/h.ts', 'src/x/a.test.ts', '../test/h'],
    ['e2e/h.ts', 'e2e/a.spec.ts', './h'],
    ['e2e/pages/h.ts', 'e2e/a.spec.ts', './pages/h'],
    ['servers/s/__tests__/h.ts', 'servers/s/a.test.ts', './__tests__/h'],
    ['servers/s/testing/h.ts', 'servers/s/a.test.ts', './testing/h'],
    ['scripts/testing/h.mjs', 'scripts/a.test.mjs', './testing/h.mjs'],
  ];
  for (const [helper, test, from] of PLACES) {
    it(`brings in the test of ${helper}`, () => {
      const repository = { [helper]: HELPER, [test]: imports(from) };
      assert.deepEqual(pick(repository, [helper]), { ...none, viaHelper: [test] });
    });

    it(`names ${helper} unused when nothing imports it`, () => {
      const repository = { [helper]: HELPER, [test]: TEST };
      assert.deepEqual(pick(repository, [helper]), { ...none, unused: [helper] });
    });
  }
});

describe('pickTests: each import form', () => {
  const HELPER_PATH = 'src/money/testing/build.ts';
  const TEST_PATH = 'src/money/deep/a.test.ts';
  const FORMS = [
    ['import … from', "import { a } from '../testing/build';"],
    ['a default import', 'import a from "../testing/build";'],
    ['a type import', "import type { A } from '../testing/build';"],
    ['an import over lines', "import {\n  a,\n  b,\n} from '../testing/build';"],
    ["import '…'", "import '../testing/build';"],
    ["import('…')", "const a = await import('../testing/build');"],
    ['export { } from', "export { a } from '../testing/build';"],
    ['export * from', "export * from '../testing/build';"],
    ['the ending .ts', "import { a } from '../testing/build.ts';"],
    ['@/', "import { a } from '@/money/testing/build';"],
    ['@/ with the ending', "import { a } from '@/money/testing/build.ts';"],
  ];
  for (const [name, line] of FORMS) {
    it(`follows ${name}`, () => {
      const repository = { [HELPER_PATH]: HELPER, [TEST_PATH]: `${line}\n` };
      assert.deepEqual(pick(repository, [HELPER_PATH]), { ...none, viaHelper: [TEST_PATH] });
    });
  }

  const ENDINGS = [
    ['src/testing/view.tsx', 'src/a.test.tsx', './testing/view'],
    ['src/testing/view.tsx', 'src/a.test.tsx', './testing/view.tsx'],
    ['scripts/testing/h.mjs', 'scripts/a.test.mjs', './testing/h'],
    ['src/test/h.ts', 'servers/s/a.test.ts', '@/test/h'],
  ];
  for (const [helper, test, from] of ENDINGS) {
    it(`finds ${helper} from ${from}`, () => {
      const repository = { [helper]: HELPER, [test]: imports(from) };
      assert.deepEqual(pick(repository, [helper]), { ...none, viaHelper: [test] });
    });
  }

  it('does not take a name that only begins alike', () => {
    const repository = {
      'src/testing/money.ts': HELPER,
      'src/testing/money-more.ts': HELPER,
      'src/short.test.ts': imports('./testing/money'),
      'src/long.test.ts': imports('./testing/money-more'),
    };
    assert.deepEqual(pick(repository, ['src/testing/money.ts']), {
      ...none,
      viaHelper: ['src/short.test.ts'],
    });
    assert.deepEqual(pick(repository, ['src/testing/money-more.ts']), {
      ...none,
      viaHelper: ['src/long.test.ts'],
    });
  });
});

describe('pickTests: chains, circles and lists', () => {
  const chain = {
    'src/testing/c.ts': HELPER,
    'src/testing/b.ts': "export { a } from './c';\n",
    'src/test/a.ts': imports('@/testing/b'),
    'src/straight.test.ts': imports('./testing/c'),
    'src/one.test.ts': imports('./testing/b'),
    'src/two.test.ts': imports('./test/a'),
    'src/apart.test.ts': imports('./money'),
    'src/money.ts': HELPER,
  };

  it('goes straight, through one and through two helpers', () => {
    assert.deepEqual(pick(chain, ['src/testing/c.ts']), {
      ...none,
      viaHelper: ['src/one.test.ts', 'src/straight.test.ts', 'src/two.test.ts'],
    });
  });

  it('lists a test once when two changed helpers lead to it', () => {
    const repository = {
      'src/testing/x.ts': HELPER,
      'src/testing/y.ts': HELPER,
      'src/z.test.ts': imports('./testing/x') + imports('./testing/y'),
      'src/a.test.ts': imports('./testing/y'),
    };
    assert.deepEqual(pick(repository, ['src/testing/y.ts', 'src/testing/x.ts']), {
      ...none,
      viaHelper: ['src/a.test.ts', 'src/z.test.ts'],
    });
  });

  it('sorts the unused helpers', () => {
    const repository = { 'src/testing/z.ts': HELPER, 'e2e/a.ts': HELPER };
    assert.deepEqual(pick(repository, ['src/testing/z.ts', 'e2e/a.ts']), {
      ...none,
      unused: ['e2e/a.ts', 'src/testing/z.ts'],
    });
  });

  it('names an unused helper also when a used helper and a test changed', () => {
    const repository = {
      'src/testing/used.ts': HELPER,
      'src/testing/unused.ts': HELPER,
      'src/a.test.ts': imports('./testing/used'),
      'src/b.test.ts': TEST,
    };
    const changed = ['src/testing/used.ts', 'src/testing/unused.ts', 'src/b.test.ts'];
    assert.deepEqual(pick(repository, changed), {
      direct: ['src/b.test.ts'],
      viaHelper: ['src/a.test.ts'],
      unused: ['src/testing/unused.ts'],
    });
  });

  const circle = {
    'src/testing/p.ts': imports('./q'),
    'src/testing/q.ts': imports('./p'),
  };

  it('does not hang on a circle of helpers without a test', () => {
    assert.deepEqual(pick(circle, ['src/testing/p.ts']), {
      ...none,
      unused: ['src/testing/p.ts'],
    });
    assert.deepEqual(pick(circle, ['src/testing/q.ts', 'src/testing/p.ts']), {
      ...none,
      unused: ['src/testing/p.ts', 'src/testing/q.ts'],
    });
  });

  it('brings in the test on a circle of helpers', () => {
    const repository = { ...circle, 'src/a.test.ts': imports('./testing/q') };
    assert.deepEqual(pick(repository, ['src/testing/p.ts']), {
      ...none,
      viaHelper: ['src/a.test.ts'],
    });
  });

  it('puts a changed test that imports a changed helper only in `direct`', () => {
    const got = pick(chain, ['src/testing/c.ts', 'src/one.test.ts']);
    assert.deepEqual(got.direct, ['src/one.test.ts']);
    assert.deepEqual(got.viaHelper, ['src/straight.test.ts', 'src/two.test.ts']);
  });

  it('brings in nothing for a changed app file', () => {
    assert.deepEqual(pick(chain, ['src/money.ts']), none);
    const repository = {
      'src/money.ts': HELPER,
      'src/testing/h.ts': imports('../money'),
      'src/a.test.ts': imports('./testing/h'),
    };
    assert.deepEqual(pick(repository, ['src/money.ts']), none);
  });
});

describe('pickTests: deleted files', () => {
  const GONE = [
    ['src/gone.test.ts', 'src/here.test.ts'],
    ['e2e/gone.spec.ts', 'e2e/here.spec.ts'],
    ['scripts/gone.test.mjs', 'scripts/here.test.mjs'],
  ];
  for (const [gone, here] of GONE) {
    it(`leaves ${gone} out of every list`, () => {
      assert.deepEqual(pick({ [here]: TEST }, [gone]), none);
      assert.deepEqual(pick({ [here]: TEST }, [gone, here]), { ...none, direct: [here] });
    });
  }

  const HELPERS = [
    ['src/testing/gone.ts', 'src/a.test.ts', './testing/gone'],
    ['e2e/gone.ts', 'e2e/a.spec.ts', './gone'],
  ];
  for (const [helper, test, from] of HELPERS) {
    it(`takes the deleted helper ${helper} without a throw, and not as a test`, () => {
      const got = pick({ [test]: imports(from) }, [helper]);
      assert.ok(!got.direct.includes(helper), 'in direct');
      assert.ok(!got.viaHelper.includes(helper), 'in viaHelper');
    });
  }
});

describe('testsOfPart', () => {
  const BROWSER_TESTS = ['e2e/a.spec.ts', 'e2e/deep/b.spec.ts', 'e2e/c.spec.ts'];
  const others = (count) =>
    Array.from(
      { length: count },
      (_, i) => [`src/t${i}.test.ts`, `servers/s/t${i}.test.ts`, `scripts/t${i}.test.mjs`][i % 3],
    );

  for (const count of [0, 1, 7, 10, 23]) {
    for (const total of [1, 2, 3, 4, 10]) {
      it(`cuts ${count} tests into ${total} parts`, () => {
        const tests = [...BROWSER_TESTS, ...others(count)];
        const shares = Array.from({ length: total }, (_, i) =>
          testsOfPart(tests, `${i + 1}/${total}`),
        );
        assert.deepEqual(shares.flat().sort(), others(count).sort());
        const sizes = shares.map((share) => share.length);
        assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `sizes ${sizes}`);
      });
    }
  }

  it('gives `browser` exactly the e2e tests', () => {
    const tests = [...others(7), ...BROWSER_TESTS];
    assert.deepEqual(testsOfPart(tests, 'browser').sort(), [...BROWSER_TESTS].sort());
  });

  const BAD = ['0/3', '4/3', 'x', '', '1/0', '-1/3', '1.5/3', '1/3/5', ' ', 'Browser', undefined];
  for (const part of BAD) {
    it(`throws on the part ${JSON.stringify(part)}`, () => {
      assert.throws(() => testsOfPart([...others(7), ...BROWSER_TESTS], part));
    });
  }
});

/**
 * A clock that only `run` moves on. Call i takes `times[i]` ms (the last time goes on for
 * every further call) and gives the failures `failures[i]`.
 */
function machine(times, failures = []) {
  let clock = 5000;
  let running = false;
  const counts = [];
  return {
    counts,
    now: () => clock,
    run: async (count) => {
      assert.equal(running, false, 'two calls at the same time');
      running = true;
      const i = counts.push(count) - 1;
      await nextTurn();
      clock += times[Math.min(i, times.length - 1)];
      running = false;
      // A script that does not end must not hang the test.
      assert.ok(counts.length < 500, 'too many calls');
      return structuredClone(failures[i] ?? []);
    },
  };
}

describe('repeatTests: how often', () => {
  const CASES = [
    ['reaches the aim exactly', [5], { aim: 30, copies: 10, budgetMs: 1000 }, [10, 10, 10]],
    ['cuts the last call to the aim', [5], { aim: 25, copies: 10, budgetMs: 1000 }, [10, 10, 5]],
    ['runs one copy at a time by itself', [5], { aim: 3, budgetMs: 1000 }, [1, 1, 1]],
    ['never goes above a small aim', [5], { aim: 4, copies: 10, budgetMs: 1000 }, [4]],
    ['calls once with no budget', [10], { aim: 50, budgetMs: 0 }, [1]],
    // After 3 calls of 10 copies: 30 + 10 = 40, above 39. By the mean of a repeat, 31.
    ['takes the mean of a call', [10], { aim: 100, copies: 10, budgetMs: 39 }, [10, 10, 10]],
    // 10 ms a call. After 3 calls: 30 spent + 10 mean = 40, not above 40, so go on.
    ['goes on at the budget', [10], { aim: 50, budgetMs: 40 }, [1, 1, 1, 1]],
    // Budget 39: after 3 calls 40 is one above.
    ['ends one above the budget', [10], { aim: 50, budgetMs: 39 }, [1, 1, 1]],
    // Spent 6, 12, 18, 48; mean 6, 6, 6, 12. After 4: 48 + 12 = 60, go. After 5 (54,
    // mean 10.8): 64.8, end. By the last or longest time the fourth call would be the end.
    ['goes by the mean after a slow call', [6, 6, 6, 30, 6], { aim: 50, budgetMs: 60 }, 5],
    // Spent 30, 36, …, 66. After 6: 60 + 10 = 70, go. After 7: 66 + 9.43, end.
    ['goes by the mean after a slow first call', [30, 6], { aim: 50, budgetMs: 70 }, 7],
  ];
  for (const [name, times, options, expected] of CASES) {
    it(name, async () => {
      const fake = machine(times);
      const result = await repeatTests({ run: fake.run, now: fake.now, ...options });
      const counts = Array.isArray(expected) ? expected : Array(expected).fill(1);
      assert.deepEqual(fake.counts, counts);
      assert.equal(
        result.repeats,
        counts.reduce((sum, count) => sum + count, 0),
      );
      assert.deepEqual(result.failed, []);
    });
  }
});

describe('repeatTests: what failed', () => {
  const failure = (test, message) => ({ test, message });
  const repeated = async (failures) => {
    const fake = machine([5], failures);
    const options = { aim: 30, copies: 10, budgetMs: 1000 };
    const result = await repeatTests({ run: fake.run, now: fake.now, ...options });
    assert.deepEqual(fake.counts, [10, 10, 10]);
    assert.equal(result.repeats, 30);
    return result.failed.toSorted((a, b) => a.test.localeCompare(b.test));
  };

  it('sums the times over calls and within one, and keeps the first message', async () => {
    const failed = await repeated([
      [failure('a', 'first'), failure('b', 'bee'), failure('a', 'second')],
      [],
      [failure('a', 'third')],
    ]);
    assert.deepEqual(failed, [
      { test: 'a', times: 3, message: 'first' },
      { test: 'b', times: 1, message: 'bee' },
    ]);
  });

  it('goes on after a failure in the first call', async () => {
    const failed = await repeated([[failure('a', 'early')]]);
    assert.deepEqual(failed, [{ test: 'a', times: 1, message: 'early' }]);
  });

  it('reports a failure of the last call', async () => {
    const failed = await repeated([[], [], [failure('a', 'late')]]);
    assert.deepEqual(failed, [{ test: 'a', times: 1, message: 'late' }]);
  });

  for (const [name, good] of [
    ['first', 0],
    ['later', 2],
  ]) {
    it(`rejects when the ${name} call rejects`, async () => {
      let calls = 0;
      const run = async () => {
        if (calls++ >= good) throw new Error('run broke');
        return [];
      };
      const options = { run, aim: 5, budgetMs: 1000, now: () => 0 };
      await assert.rejects(async () => repeatTests(options), /run broke/);
    });
  }
});

const UNIT_TESTS = ['src/a.test.ts', 'src/deep/b.test.ts'];
const ROOTS = [
  ['a Unix root', '/home/runner/work/app/app'],
  ['a Windows root', 'E:/work/app'],
];

const assertion = (fullName, status = 'passed', message) => ({
  ancestorTitles: [],
  fullName,
  status,
  title: fullName,
  duration: 2,
  failureMessages: message ? [message] : [],
  meta: {},
});

const failedAssertion = (fullName, message) => assertion(fullName, 'failed', message);

const unitFile = (root, path, results = [assertion('adds')], status = 'passed', message = '') => ({
  assertionResults: results,
  startTime: 1,
  endTime: 3,
  status,
  message,
  name: `${root}/${path}`,
});

const unitReport = (testResults) => ({
  numTotalTests: testResults.length,
  success: testResults.every((file) => file.status === 'passed'),
  startTime: 1,
  testResults,
});

/** The item holds all of these words in `test`, and `message` in its message. */
function assertItem(item, words, message) {
  for (const word of words) assert.ok(item.test.includes(word), `test lacks ${word}`);
  assert.equal(typeof item.message, 'string', 'message must be a string');
  if (message) assert.ok(item.message.includes(message), `message lacks ${message}`);
}

for (const [rootName, root] of ROOTS) {
  describe(`readUnitReport with ${rootName}`, () => {
    const [A, B] = UNIT_TESTS;
    const read = (files, tests = UNIT_TESTS) => readUnitReport(unitReport(files), tests, root);
    const green = (path) => unitFile(root, path);
    const red = (path, results, message = '') => unitFile(root, path, results, 'failed', message);

    it('gives nothing for all green', () => {
      const skips = ['skipped', 'pending', 'todo'].map((status) => assertion(status, status));
      assert.deepEqual(read([green(A), unitFile(root, B, skips)]), []);
    });

    it('names the file and title of a failed test', () => {
      const results = [assertion('adds'), failedAssertion('sum rounds cents', 'expected 2')];
      const got = read([green(A), red(B, results)]);
      assert.equal(got.length, 1);
      assertItem(got[0], [B, 'sum rounds cents'], 'expected 2');
    });

    it('gives an item for each of two red tests in one file', () => {
      const results = [failedAssertion('one', 'bad one'), failedAssertion('two', 'bad two')];
      const got = read([red(A, results), green(B)]);
      assert.equal(got.length, 2);
      assertItem(got[0], [A, 'one'], 'bad one');
      assertItem(got[1], [A, 'two'], 'bad two');
    });

    it('does not hide the red test of a file that has a message too', () => {
      const file = red(A, [failedAssertion('one', 'bad one')], 'Error: afterAll broke');
      const got = read([file, green(B)]);
      assert.ok(
        got.some((item) => item.test.includes(A) && item.test.includes('one')),
        'the red test is missing',
      );
    });

    const FILE_FAULTS = [
      ['that did not load', [], 'Cannot find module ./gone'],
      ['with all tests green', [assertion('adds')], 'afterAll broke'],
      ['that did not finish', [assertion('adds', 'pending')], ''],
    ];
    for (const [name, results, message] of FILE_FAULTS) {
      it(`names a red file ${name}`, () => {
        const got = read([red(A, results, message), green(B)]);
        assert.equal(got.length, 1);
        assertItem(got[0], [A], message);
      });
    }

    it('names a file that is not in the report', () => {
      const got = read([green(A)]);
      assert.equal(got.length, 1);
      assertItem(got[0], [B]);
    });

    it('names the faults of files next to a red test', () => {
      const C = 'src/c.test.ts';
      const got = read(
        [red(A, [failedAssertion('one', 'bad one')]), red(B, [], 'did not load')],
        [A, B, C],
      );
      assert.equal(got.length, 3);
      for (const words of [[A, 'one'], [B], [C]]) {
        assert.ok(
          got.some((item) => words.every((word) => item.test.includes(word))),
          `${words} is missing`,
        );
      }
    });

    it('names every file of an empty report', () => {
      const got = read([]);
      assert.equal(got.length, 2);
      for (const path of UNIT_TESTS) {
        assert.ok(
          got.some((item) => item.test.includes(path)),
          `${path} is missing`,
        );
      }
    });

    it('tells the same title in two files apart', () => {
      const results = [failedAssertion('adds', 'bad')];
      const got = read([red(A, results), red(B, results)]);
      assert.equal(got.length, 2);
      assert.notEqual(got[0].test, got[1].test);
    });
  });
}

const attempt = (status, message) => ({
  workerIndex: 0,
  status,
  duration: 5,
  errors: message ? [{ message }] : [],
  ...(message ? { error: { message } } : {}),
});

const RESULTS = {
  expected: () => [attempt('passed')],
  skipped: () => [attempt('skipped')],
  unexpected: (message) => [attempt('failed', message)],
  flaky: (message) => [attempt('failed', message), attempt('passed')],
  mystery: () => [attempt('passed')],
};

const browserTest = (status = 'expected', message = 'boom', projectName = 'chromium') => ({
  timeout: 30000,
  expectedStatus: status === 'skipped' ? 'skipped' : 'passed',
  projectId: projectName,
  projectName,
  results: RESULTS[status](message),
  status,
});

const spec = (file, title, tests = [browserTest()]) => ({
  title,
  ok: tests.every((test) => test.status !== 'unexpected'),
  tags: [],
  tests,
  file,
  line: 3,
  column: 1,
});

const suite = (file, specs, suites = [], title = file) => ({
  title,
  file,
  line: 0,
  column: 0,
  specs,
  ...(suites.length ? { suites } : {}),
});

const browserReport = (suites, errors = []) => ({ config: {}, suites, errors, stats: {} });

describe('readBrowserReport', () => {
  const TESTS = ['e2e/a.spec.ts', 'e2e/flows/b.spec.ts'];
  const [A, B] = TESTS;
  const greenA = suite('a.spec.ts', [spec('a.spec.ts', 'opens')]);
  const greenB = suite('flows/b.spec.ts', [spec('flows/b.spec.ts', 'saves')]);
  const aWith = (...specs) => browserReport([suite('a.spec.ts', specs), greenB]);
  const read = (report) => readBrowserReport(report, TESTS);

  it('gives nothing for expected and skipped tests', () => {
    const skipped = spec('a.spec.ts', 'later', [browserTest('skipped')]);
    assert.deepEqual(read(aWith(spec('a.spec.ts', 'opens'), skipped)), []);
  });

  for (const status of ['unexpected', 'flaky', 'mystery']) {
    it(`names the file and title of a ${status} test`, () => {
      const red = spec('a.spec.ts', 'keeps the total', [browserTest(status, 'total was 0')]);
      const got = read(aWith(spec('a.spec.ts', 'opens'), red));
      assert.equal(got.length, 1);
      assertItem(got[0], [A, 'keeps the total'], status === 'mystery' ? '' : 'total was 0');
    });
  }

  it('gives an item for each of two red tests in one file', () => {
    const got = read(
      aWith(
        spec('a.spec.ts', 'first one', [browserTest('unexpected', 'bad one')]),
        spec('a.spec.ts', 'second one', [browserTest('unexpected', 'bad two')]),
      ),
    );
    assert.equal(got.length, 2);
    assertItem(got[0], [A, 'first one'], 'bad one');
    assertItem(got[1], [A, 'second one'], 'bad two');
  });

  it('finds failures in an inner and an inner-inner suite', () => {
    const red = (title) => spec('flows/b.spec.ts', title, [browserTest('unexpected', title)]);
    const inner2 = suite('flows/b.spec.ts', [red('deepest')], [], 'inner');
    const inner = suite('flows/b.spec.ts', [red('deep')], [inner2], 'outer');
    const got = read(browserReport([greenA, suite('flows/b.spec.ts', [], [inner])]));
    assert.equal(got.length, 2);
    for (const title of ['deep', 'deepest']) {
      assert.ok(
        got.some((item) => item.test.includes(B) && item.message.includes(title)),
        `${title} is missing`,
      );
    }
  });

  const red = (project) => browserTest('unexpected', 'bad', project);
  const twice = (...projects) => {
    const got = read(aWith(spec('a.spec.ts', 'opens', projects.map(red))));
    assert.equal(got.length, 2);
    for (const item of got) assertItem(item, [A, 'opens'], 'bad');
    return got;
  };

  it('counts both failures of two projects of one spec', () => {
    twice('chromium', 'webkit');
  });

  // Playwright writes repeats as one spec with a test for each repeat.
  it('gives two repeats of one spec the same name, so that their times add up', () => {
    const got = twice('chromium', 'chromium');
    assert.equal(got[0].test, got[1].test);
  });

  it('counts the one red project of a spec', () => {
    const tests = [browserTest('expected'), red('webkit')];
    const got = read(aWith(spec('a.spec.ts', 'opens', tests)));
    assert.equal(got.length, 1);
    assertItem(got[0], [A, 'opens'], 'bad');
  });

  it('tells the same title in two files apart', () => {
    const redOpens = (file) => suite(file, [spec(file, 'opens', [red()])]);
    const got = read(browserReport([redOpens('a.spec.ts'), redOpens('flows/b.spec.ts')]));
    assert.equal(got.length, 2);
    assert.notEqual(got[0].test, got[1].test);
  });

  it('names an error and a missing file next to a red test', () => {
    const redA = suite('a.spec.ts', [spec('a.spec.ts', 'opens', [browserTest('unexpected')])]);
    const got = read(browserReport([redA], [{ message: 'global setup broke' }]));
    assert.equal(got.length, 3);
    assert.ok(
      got.some((item) => item.test.includes(A) && item.test.includes('opens')),
      'the red test is missing',
    );
    assert.ok(
      got.some((item) => item.message.includes('global setup broke')),
      'the error is missing',
    );
    assert.ok(
      got.some((item) => item.test.includes(B)),
      'the missing file is missing',
    );
  });

  it('counts an error outside a test', () => {
    const got = read(browserReport([greenA, greenB], [{ message: 'global setup broke' }]));
    assert.equal(got.length, 1);
    assertItem(got[0], [], 'global setup broke');
  });

  it('names a file that is not in the report', () => {
    const got = read(browserReport([greenA]));
    assert.equal(got.length, 1);
    assertItem(got[0], [B]);
  });

  it('names every file of an empty report', () => {
    const got = read(browserReport([]));
    assert.equal(got.length, 2);
    for (const path of TESTS) {
      assert.ok(
        got.some((item) => item.test.includes(path)),
        `${path} is missing`,
      );
    }
  });
});
