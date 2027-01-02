// Tests for build-code.ts, run with `node --test scripts/build-code.test.mjs`.
// They use their own Git repository in the temporary folder, and none of this machine's Git settings.
// The tests of the first group build one chain of commits, so they run in order.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const MODULE = new URL('./build-code.ts', import.meta.url).href;
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'exospine-build-code-')));
const EMPTY_CONFIG = join(BASE, 'empty-gitconfig');
writeFileSync(EMPTY_CONFIG, '');
after(() => rmSync(BASE, { recursive: true, force: true, maxRetries: 5 }));

const ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))),
  XDG_CONFIG_HOME: BASE,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: EMPTY_CONFIG,
  GIT_CEILING_DIRECTORIES: BASE,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_AUTHOR_DATE: '2026-01-01T12:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_DATE: '2026-01-01T12:00:00Z',
};

const git = (root, ...args) =>
  execFileSync('git', args, { cwd: root, env: ENV, encoding: 'utf8', stdio: 'pipe' }).trim();

function write(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** Commits everything and returns the code that this commit would give. */
function commit(root) {
  git(root, 'add', '--all');
  git(root, 'commit', '--quiet', '--message', 'A change');
  return git(root, 'rev-parse', 'HEAD').slice(0, 8);
}

let changes = 0;
function change(root, ...paths) {
  changes += 1;
  for (const path of paths) write(root, path, `change ${changes}\n`);
  return commit(root);
}

function newRepo(name) {
  const root = join(BASE, name);
  mkdirSync(root);
  git(root, 'init', '--quiet', '--template=');
  return root;
}

const CHILD = `
const [url, root, wanted, out] = process.argv.slice(1);
const { buildCode } = await import(url);
const { writeFileSync } = await import('node:fs');
writeFileSync(out, JSON.stringify(await buildCode(root, wanted === 'true')));
`;

function run(root, wanted) {
  const out = join(BASE, 'result.json');
  rmSync(out, { force: true });
  const args = ['--input-type=module', '--eval', CHILD, MODULE, root, String(wanted), out];
  const printed = execFileSync(process.execPath, args, {
    cwd: BASE,
    env: ENV,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  return { code: JSON.parse(readFileSync(out, 'utf8')), printed };
}

const gives = (root, code) => assert.deepEqual(run(root, true), { code, printed: '' });

function warns(root) {
  const { code, printed } = run(root, true);
  assert.equal(code, 'dev');
  const lines = printed.replace(/\r?\n$/, '').split('\n');
  assert.equal(lines.length, 1, printed);
  assert.ok(lines[0].startsWith('::warning::'), printed);
}

const SHIPPED = [
  'index.html',
  'public/icon.svg',
  'src/main.tsx',
  'package.json',
  'package-lock.json',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
];
const DEEP = ['src/features/a/components/deep/View.tsx', 'public/fonts/latin/deep/font.woff2'];
const LOOK_ALIKE = ['src/testimony/a.ts', 'src/db/testing-notes.ts', 'src/latest.ts'];
const NOT_SHIPPED = [
  'src/__tests__/helper.ts',
  'src/domain/money/deep/__tests__/helper.ts',
  'src/shared/sum.test.ts',
  'src/shared/View.test.tsx',
  'src/test/setup.ts',
  'src/db/testing/sample.ts',
  'src/db/dev/seed.ts',
  'README.md',
  'e2e/walk.spec.ts',
  'scripts/tool.mjs',
  'servers/server.ts',
  '.github/workflows/ci.yml',
  'docs/index.html',
];

describe('build code in a repository with its whole history', () => {
  const root = newRepo('repo');
  let newest = change(root, ...SHIPPED);
  const head = change(root, 'README.md');

  it('is dev and silent when not wanted', () => {
    assert.deepEqual(run(root, false), { code: 'dev', printed: '' });
  });

  it('is the newest commit that touched a shipped path', () => {
    assert.notEqual(head, newest);
    assert.match(newest, /^[0-9a-f]{8}$/);
    gives(root, newest);
  });

  for (const path of [...SHIPPED, ...DEEP, ...LOOK_ALIKE]) {
    it(`changes with ${path}`, () => {
      newest = change(root, path);
      gives(root, newest);
    });
  }

  it('changes when a shipped file is deleted', () => {
    rmSync(join(root, DEEP[0]));
    newest = commit(root);
    gives(root, newest);
  });

  for (const path of NOT_SHIPPED) {
    it(`keeps the code for ${path}`, () => {
      assert.notEqual(change(root, path), newest);
      gives(root, newest);
    });
  }

  it('changes with a shipped file and a test in one commit', () => {
    newest = change(root, 'src/main.tsx', 'src/main.test.tsx');
    gives(root, newest);
  });

  it('is dev with a warning in a clone without the whole history', () => {
    const clone = join(BASE, 'shallow');
    git(BASE, 'clone', '--quiet', '--depth', '1', pathToFileURL(root).href, clone);
    assert.equal(git(clone, 'rev-parse', '--is-shallow-repository'), 'true');
    warns(clone);
  });
});

describe('build code elsewhere', () => {
  it('is dev with a warning without a repository', () => {
    const root = join(BASE, 'plain');
    write(root, 'src/main.tsx', 'no repository\n');
    warns(root);
  });

  it('works in a root with a space in its name', () => {
    const root = newRepo('a repo with spaces');
    const code = change(root, 'src/main.tsx');
    change(root, 'README.md');
    gives(root, code);
  });
});
