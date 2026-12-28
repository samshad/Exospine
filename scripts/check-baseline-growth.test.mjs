// Tests for check-baseline-growth (the main-modules baseline may only shrink),
// run with `node --test scripts`. Same shape as check-scripts.test.mjs. Each
// test builds its own git repository in a temporary folder.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const BASELINE = 'scripts/main-modules-baseline.json';
const KEPT = 'src/features/kept.ts';
const OTHER = 'src/features/other.ts';
const ADDED = 'src/features/added.ts';

// A hook or worktree must not point git at the real repository.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);

let root = '';

function git(...args) {
  const result = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.error ?? result.stderr}`);
  return result.stdout.trim();
}

function put(path, text) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

const list = (modules) => put(BASELINE, `${JSON.stringify(modules, null, 2)}\n`);

function commit() {
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  return git('rev-parse', 'HEAD');
}

function run(ref) {
  const script = join(SCRIPTS, 'check-baseline-growth.mjs');
  const result = spawnSync(process.execPath, [script, root, ref], { env, encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-growth-'));
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.hooksPath', 'no-hooks');
  git('config', 'core.excludesFile', 'no-excludes');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('check-baseline-growth', () => {
  // Commits `before`, then leaves `after` in the working folder.
  const change = (before, after) => {
    list(before);
    const ref = commit();
    list(after);
    return run(ref);
  };

  it('passes when the list is the same', () => {
    const result = change([KEPT, OTHER], [KEPT, OTHER]);
    assert.equal(result.code, 0, result.out);
  });

  it('passes when an entry is removed', () => {
    const result = change([KEPT, OTHER], [KEPT]);
    assert.equal(result.code, 0, result.out);
  });

  it('fails on an added entry and names only that one', () => {
    const result = change([KEPT], [KEPT, ADDED]);
    assert.equal(result.code, 1, result.out);
    assert.ok(result.out.includes(ADDED), result.out);
    assert.ok(!result.out.includes(KEPT), result.out);
  });

  it('fails when one entry is swapped for another', () => {
    const result = change([KEPT, OTHER], [KEPT, ADDED]);
    assert.equal(result.code, 1, result.out);
    assert.ok(result.out.includes(ADDED), result.out);
  });

  const notCompared = (result) => {
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /not compared/);
  };

  it('fails on an unknown ref', () => {
    list([KEPT]);
    commit();
    notCompared(run('no-such-ref'));
  });

  it('fails on an empty ref instead of comparing with the index', () => {
    list([KEPT]);
    commit();
    git('add', BASELINE);
    notCompared(run(''));
  });

  it('fails when the ref has no baseline file', () => {
    put('README.md', 'no baseline yet\n');
    const ref = commit();
    list([KEPT]);
    notCompared(run(ref));
  });
});
