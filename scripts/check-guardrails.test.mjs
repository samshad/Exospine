// Tests for check-text-once and the main chunk budget, run with
// `node --test scripts`. Same shape as check-scripts.test.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { chunkBudgetProblems } from './chunk-budget.mjs';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-guard-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function put(path, text) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

function run(script) {
  const result = spawnSync(process.execPath, [join(SCRIPTS, script), root], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

describe('check-text-once', () => {
  it('passes when each text is exported once', () => {
    put('src/a.ts', "export const SKIP_TEXT = 'Skip';\n");
    put('src/b.ts', "export const RECEIVE_TEXT = 'Receive';\n");
    assert.equal(run('check-text-once.mjs').code, 0);
  });

  it('fails on one text exported from two modules and names both', () => {
    put('src/domain/a.ts', "export const SKIP_TEXT = 'Skip';\n");
    put('src/features/x/model/b.ts', 'export const SKIP = `Skip`;\n');
    const result = run('check-text-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /'Skip'/);
    assert.match(result.out, /src\/domain\/a\.ts/);
    assert.match(result.out, /src\/features\/x\/model\/b\.ts/);
  });

  it('sees texts inside object values and arrays, ignoring spacing', () => {
    put('src/a.ts', "export const SCOPE = { one: 'Only this one' } as const;\n");
    put('src/b.ts', "export const CHOICES = ['Only  this\\none'];\n");
    assert.equal(run('check-text-once.mjs').code, 1);
  });

  it('fails on a private const copy of an exported text', () => {
    put('src/a.ts', "export const REPORTS_TEXT = 'Reports';\n");
    put('src/b.tsx', "const REPORTS = 'Reports';\nexport const X = REPORTS;\n");
    const result = run('check-text-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /src\/b\.tsx/);
  });

  it('fails on a text a top-level function returns, not a nested callback', () => {
    put('src/a.ts', "export const ACCOUNT_TEXT = 'Account';\n");
    put('src/b.ts', "export function columns() {\n  return ['Day', 'Account'];\n}\n");
    assert.equal(run('check-text-once.mjs').code, 1);
    put('src/b.ts', "export function columns() {\n  const f = () => 'Account';\n  return f;\n}\n");
    assert.equal(run('check-text-once.mjs').code, 0);
  });

  it('ignores keys, codes, PascalCase names, tests and src/db/dev', () => {
    put('src/a.ts', "export const A = { 'Skip': 'skip', kind: 'USD' };\nconst B = 'DataPage';\n");
    put('src/b.ts', "export const B = { skip: 'skip', code: 'USD' };\nconst C = 'DataPage';\n");
    put('src/__tests__/a.test.ts', "export const S = 'Receive';\n");
    put('src/c.test.ts', "export const S = 'Receive';\n");
    put('src/db/dev/demo.ts', "export const S = 'Receive';\n");
    put('src/d.ts', "export const S = 'Receive';\n");
    assert.equal(run('check-text-once.mjs').code, 0);
  });

  it('ignores generic UI labels such as Save and None', () => {
    put('src/a.ts', "export const A = { save: 'Save', none: 'None' };\n");
    put('src/b.ts', "export const SAVE_LABEL = 'Save';\nexport const NONE = 'None';\n");
    assert.equal(run('check-text-once.mjs').code, 0);
  });

  it('allows the same text twice in one module', () => {
    put('src/a.ts', "export const A = 'Saved.';\nexport const B = { done: 'Saved.' };\n");
    assert.equal(run('check-text-once.mjs').code, 0);
  });

  it('passes a baselined copy and fails it once stale', () => {
    put('src/a.ts', "export const A = 'Saved.';\n");
    put('src/b.ts', "export const B = 'Saved.';\n");
    put(
      'scripts/text-once-baseline.json',
      '{ "Saved.": "same word, different job: one closes a form, one reports a sync" }',
    );
    assert.equal(run('check-text-once.mjs').code, 0);
    put('src/b.ts', "export const B = 'Done.';\n");
    const result = run('check-text-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /Stale/);
  });

  // Each text is exported from both modules, so only the baseline value decides.
  const copy = (...texts) => {
    const source = texts.map((text, i) => `export const T${i} = '${text}';\n`).join('');
    put('src/a.ts', source);
    put('src/b.ts', source);
  };
  const baseline = (entries) => put('scripts/text-once-baseline.json', JSON.stringify(entries));

  for (const value of [
    'predates the private-const scan',
    'same word, different job',
    'real copy',
    'same word, different job: ',
    'real copy: T0 in src/a.ts',
  ]) {
    it(`fails on the baseline value "${value}" and names that entry only`, () => {
      copy('Quarterly tithe', 'Harvest ledger');
      baseline({
        'Quarterly tithe': value,
        'Harvest ledger': 'same word, different job: one heads a column, the other titles a page',
      });
      const result = run('check-text-once.mjs');
      assert.equal(result.code, 1, result.out);
      assert.match(result.out, /Quarterly tithe/);
      assert.doesNotMatch(result.out, /Harvest ledger/);
      assert.doesNotMatch(result.out, /Stale/);
    });
  }

  it('passes a copy that is judged a different job', () => {
    copy('Quarterly tithe');
    baseline({
      'Quarterly tithe': 'same word, different job: one heads a column, the other titles a page',
    });
    const result = run('check-text-once.mjs');
    assert.equal(result.code, 0, result.out);
  });

  it('fails a stale entry that is judged a different job, and names it', () => {
    put('src/a.ts', "export const A = 'Quarterly tithe';\n");
    put('src/b.ts', "export const B = 'Harvest ledger';\n");
    baseline({ 'Quarterly tithe': 'same word, different job: one is a heading, one a button' });
    const result = run('check-text-once.mjs');
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /Stale/);
    assert.match(result.out, /Quarterly tithe/);
  });

  it('fails when src holds no file', () => {
    const result = run('check-text-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /nothing was checked/);
  });
});

describe('main chunk budget', () => {
  // `reason: null` leaves the key out of the JSON.
  const build = (bytes, baseline, reason = `${baseline} kB: the size of a test build`) => {
    put(
      'dist/index.html',
      '<script type="module" crossorigin src="/assets/index-abc.js"></script>',
    );
    put('dist/assets/index-abc.js', 'x'.repeat(bytes));
    put(
      'scripts/chunk-baseline.json',
      JSON.stringify(
        reason === null ? { mainChunkKb: baseline } : { mainChunkKb: baseline, reason },
      ),
    );
    put('dist/main-modules.json', JSON.stringify({ modules: ['index.html'], importers: {} }));
    put('scripts/main-modules-baseline.json', '[]');
  };

  it('passes up to the baseline plus 10 kB', () => {
    build(20_000, 10);
    assert.deepEqual(chunkBudgetProblems(root), []);
  });

  it('fails above the budget and says how to raise the baseline', () => {
    build(20_001, 10);
    const problem = chunkBudgetProblems(root).join('\n');
    assert.match(problem, /index-abc\.js is 20\.00 kB/);
    assert.match(problem, /scripts\/chunk-baseline\.json/);
    assert.match(problem, /measured size \(20\.00\)/);
  });

  it('fails when dist/index.html loads no module script', () => {
    put('dist/index.html', '<html></html>');
    put('scripts/chunk-baseline.json', '{ "mainChunkKb": 10, "reason": "10 kB: a test" }');
    assert.match(chunkBudgetProblems(root).join('\n'), /not measured/);
  });

  const reasonProblem = (baseline) =>
    `build-strict: scripts/chunk-baseline.json needs a "reason" that starts with "${baseline} kB: " and says why the main chunk has this size.`;

  it('passes a reason that starts with the baseline, decimals included', () => {
    build(20_000, 640.75, '640.75 kB: the size of master');
    assert.deepEqual(chunkBudgetProblems(root), []);
  });

  for (const [name, reason] of [
    ['no reason', null],
    ['spaces only after the size', '640.75 kB:    '],
    ['nothing after the size', '640.75 kB: '],
    ['a reason that names another size', '642.52 kB: the size of master'],
  ]) {
    it(`fails on ${name}`, () => {
      build(20_000, 640.75, reason);
      assert.deepEqual(chunkBudgetProblems(root), [reasonProblem(640.75)]);
    });
  }

  it('reports a wrong reason and a size over budget together', () => {
    build(20_001, 10, '11 kB: the size of another build');
    const problems = chunkBudgetProblems(root);
    assert.equal(problems.length, 2, problems.join('\n'));
    assert.equal(problems.filter((p) => p === reasonProblem(10)).length, 1);
    assert.equal(problems.filter((p) => p.includes('measured size (20.00)')).length, 1);
  });
});

describe('the session storage lint rule', () => {
  // The made-up file is in no tsconfig: without this the parser stops and no rule runs.
  const projectService = { allowDefaultProject: ['src/shared/lib/x.ts'] };
  const eslint = new ESLint({
    cwd: join(SCRIPTS, '..'),
    overrideConfig: {
      files: ['src/shared/lib/x.ts'],
      languageOptions: { parserOptions: { projectService } },
    },
  });
  const lint = async (code, filePath) => {
    const [result] = await eslint.lintText(code, { filePath });
    return result.messages;
  };
  const refusals = (messages) =>
    messages.map((m) => m.ruleId).filter((id) => /^no-restricted-(properties|globals)$/.test(id));

  for (const [form, rule] of [
    ['sessionStorage', 'no-restricted-globals'],
    ['window.sessionStorage', 'no-restricted-properties'],
    ['globalThis.sessionStorage', 'no-restricted-properties'],
    ['self.sessionStorage', 'no-restricted-properties'],
  ]) {
    it(`refuses ${form} in a source file`, async () => {
      const messages = await lint(`export const store = ${form};\n`, 'src/shared/lib/x.ts');
      assert.deepEqual(refusals(messages), [rule]);
    });
  }

  it('allows them in the history session module', async () => {
    const code = [
      'export const stores = [',
      '  sessionStorage,',
      '  window.sessionStorage,',
      '  globalThis.sessionStorage,',
      '  self.sessionStorage,',
      '];',
      '',
    ].join('\n');
    const messages = await lint(code, 'src/shared/lib/history-session.ts');
    assert.deepEqual(
      messages.filter((m) => m.fatal),
      [],
    );
    assert.deepEqual(refusals(messages), []);
  });
});
