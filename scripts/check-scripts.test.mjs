// Tests for the check scripts, run with `node --test scripts`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-check-'));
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

describe('check-no-sql-in-hooks', () => {
  it('passes when hooks hold no SQL', () => {
    put(
      'src/db/hooks/use-x.ts',
      "// SELECT in a comment is fine\nexport const select = 'delete';\n",
    );
    assert.equal(run('check-no-sql-in-hooks.mjs').code, 0);
  });

  it('fails on a SQL statement in a hook and names the file', () => {
    put('src/db/hooks/use-x.ts', 'export const q = `SELECT id FROM entries`;\n');
    const result = run('check-no-sql-in-hooks.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /use-x\.ts/);
  });

  it('ignores SQL in repositories', () => {
    put('src/db/hooks/use-x.ts', 'export const x = 1;\n');
    put('src/db/repositories/r.ts', "export const q = 'DELETE FROM entries';\n");
    assert.equal(run('check-no-sql-in-hooks.mjs').code, 0);
  });

  it('fails when src/db/hooks holds no file', () => {
    put('src/db/repositories/r.ts', "export const q = 'DELETE FROM entries';\n");
    const result = run('check-no-sql-in-hooks.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /nothing was checked/);
  });
});

describe('check-sql-once', () => {
  it('passes when each statement is written once', () => {
    put('src/db/repositories/a.ts', "export const q = 'SELECT id FROM accounts';\n");
    put('src/db/repositories/b.ts', "export const q = 'SELECT id FROM books';\n");
    assert.equal(run('check-sql-once.mjs').code, 0);
  });

  it('fails on the same statement in two files, ignoring spacing, and names both', () => {
    put('src/db/repositories/a.ts', "export const q = 'DELETE FROM entries WHERE id = ?';\n");
    put('src/db/snapshot/b.ts', 'export const q = `DELETE FROM entries\n  WHERE id = ?`;\n');
    const result = run('check-sql-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /a\.ts/);
    assert.match(result.out, /b\.ts/);
  });

  it('fails on the same statement twice in one file', () => {
    put(
      'src/db/repositories/a.ts',
      "export const a = 'SELECT COUNT(*) FROM accounts';\nexport const b = 'SELECT COUNT(*) FROM accounts';\n",
    );
    assert.equal(run('check-sql-once.mjs').code, 1);
  });

  it('ignores plain words and test files', () => {
    put('src/domain/a.ts', "export const kind = 'DELETE';\n");
    put('src/db/__tests__/a.test.ts', "export const q = 'SELECT id FROM accounts';\n");
    put('src/db/repositories/a.ts', "export const q = 'SELECT id FROM accounts';\n");
    assert.equal(run('check-sql-once.mjs').code, 0);
  });

  it('passes two different statements after an apostrophe in a comment', () => {
    put(
      'src/db/repositories/a.ts',
      "// the row's stamp\nexport const a = 'SELECT id FROM accounts';\nexport const b = 'SELECT id FROM books';\n",
    );
    assert.equal(run('check-sql-once.mjs').code, 0);
  });

  it('sees a copied statement after an apostrophe in a comment', () => {
    put(
      'src/db/repositories/a.ts',
      "// the row's stamp\nexport const a = 'SELECT id FROM accounts';\n",
    );
    put('src/db/repositories/b.ts', "export const b = 'SELECT id FROM accounts';\n");
    const result = run('check-sql-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /a\.ts/);
    assert.match(result.out, /b\.ts/);
  });

  it('sees a copied statement in double quotes and inside a nested template', () => {
    put('src/db/repositories/a.ts', 'export const a = "DELETE FROM entries WHERE id = ?";\n');
    put(
      'src/db/repositories/b.ts',
      "export const b = (on: boolean) => `${on ? `DELETE FROM entries WHERE id = ?` : ''}`;\n",
    );
    const result = run('check-sql-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /a\.ts/);
    assert.match(result.out, /b\.ts/);
  });

  it('fails when src holds no file', () => {
    const result = run('check-sql-once.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /nothing was checked/);
  });
});

describe('check-dupe-markers', () => {
  const START = '// jscpd:ignore-start -- thin wrapper';
  const END = '// jscpd:ignore-end';
  const file = (starts) => `${`${START}\nconst a = 1;\n${END}\n`.repeat(starts)}`;
  const baseline = (counts) => put('scripts/dupe-markers-baseline.json', JSON.stringify(counts));

  it('passes at the baseline', () => {
    put('src/a.ts', file(2));
    put('src/b.ts', 'export const b = 1;\n');
    baseline({ 'src/a.ts': 2 });
    assert.equal(run('check-dupe-markers.mjs').code, 0);
  });

  it('fails on a marker with no reason', () => {
    put('src/a.ts', '// jscpd:ignore-start\nconst a = 1;\n// jscpd:ignore-end\n');
    baseline({ 'src/a.ts': 1 });
    const result = run('check-dupe-markers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /reason/);
  });

  it('fails on an unclosed start', () => {
    put('src/a.ts', `${START}\nconst a = 1;\n`);
    baseline({ 'src/a.ts': 1 });
    const result = run('check-dupe-markers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /jscpd:ignore-end/);
  });

  it('fails on an end with no open start', () => {
    put('src/a.ts', `${END}\n${START}\nconst a = 1;\n`);
    baseline({ 'src/a.ts': 1 });
    const result = run('check-dupe-markers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /jscpd:ignore-end with no jscpd:ignore-start/);
  });

  it('fails on a file over its count and names it', () => {
    put('src/a.ts', file(2));
    baseline({ 'src/a.ts': 1 });
    const result = run('check-dupe-markers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /New jscpd:ignore marker in src\/a\.ts/);
  });

  it('fails on a stale baseline entry', () => {
    put('src/a.ts', file(1));
    baseline({ 'src/a.ts': 2 });
    const result = run('check-dupe-markers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /Stale/);
  });

  it('fails when src holds no file', () => {
    baseline({});
    const result = run('check-dupe-markers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /nothing was checked/);
  });
});
