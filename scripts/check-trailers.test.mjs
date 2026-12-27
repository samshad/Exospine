// Tests for check-trailers, run with `node --test scripts/check-trailers.test.mjs`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-trailers-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function run(script) {
  const result = spawnSync(process.execPath, [join(SCRIPTS, script), root], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

describe('check-trailers', () => {
  const TRAILERS = [
    'Co-authored-by: Gemini Code Assist <gemini-code-assist[bot]@users.noreply.github.com>',
    'Co-authored-by: Antigravity for GitHub <334007313+antigravity-for-github[bot]@users.noreply.github.com>',
    'Co-authored-by: Claude <noreply@anthropic.com>',
  ];
  const git = (...args) => {
    const result = spawnSync(
      'git',
      [
        '-C',
        root,
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@t',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
  };
  const commit = (message) => git('commit', '--allow-empty', '--quiet', '-m', message);
  const signed = (subject) => `${subject}\n\n${TRAILERS.join('\n')}\n`;
  const repo = () => {
    git('init', '--quiet');
    commit('base');
  };
  const markMaster = () => git('update-ref', 'refs/remotes/origin/master', 'HEAD');

  it('passes with no origin/master', () => {
    repo();
    commit('no trailers');
    assert.equal(run('check-trailers.mjs').code, 0);
  });

  it('passes when the range is empty', () => {
    repo();
    markMaster();
    assert.equal(run('check-trailers.mjs').code, 0);
  });

  it('passes when every commit carries the three trailers, in any case', () => {
    repo();
    markMaster();
    commit(signed('one'));
    commit(signed('two').replaceAll('Co-authored-by', 'Co-Authored-By'));
    assert.equal(run('check-trailers.mjs').code, 0);
  });

  it('fails and names a commit missing one trailer', () => {
    repo();
    markMaster();
    commit(signed('one'));
    commit(`two\n\n${TRAILERS.slice(0, 2).join('\n')}\n`);
    const result = run('check-trailers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /Claude <noreply@anthropic\.com>/);
    assert.doesNotMatch(result.out, /Antigravity/);
  });

  const mergeSide = (...config) => {
    git('checkout', '--quiet', '-b', 'side');
    commit(signed('side'));
    git('checkout', '--quiet', '-');
    commit(signed('main'));
    git(...config, 'merge', '--no-ff', '--quiet', '-m', 'Merge side', 'side');
  };

  it('fails on a merge commit with no trailers', () => {
    repo();
    markMaster();
    mergeSide();
    const result = run('check-trailers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /lacks/);
  });

  it('skips a commit GitHub committed, even a merge with no trailers', () => {
    repo();
    markMaster();
    mergeSide('-c', 'user.email=noreply@github.com');
    assert.equal(run('check-trailers.mjs').code, 0);
  });

  it('skips a non-merge commit with none of the three trailers', () => {
    repo();
    markMaster();
    commit(signed('agent'));
    commit('owner: fix a typo');
    assert.equal(run('check-trailers.mjs').code, 0);
  });

  it('fails a commit with only one of the three trailers', () => {
    repo();
    markMaster();
    commit(`one\n\n${TRAILERS[2]}\n`);
    const result = run('check-trailers.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /Antigravity/);
  });
});
