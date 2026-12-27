// Tests for check-app-only.mjs, run with `node --test scripts`. Each test runs the real
// script on a small git repository in a temporary folder, never on this one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
let root = '';
let env = {};

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'exospine-app-only-')));
  // Git stays inside the temporary folder: no inherited GIT_DIR, no search above it.
  env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  env.GIT_CEILING_DIRECTORIES = dirname(root);
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function git(...args) {
  const result = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
}

/** Makes a repository whose one commit holds exactly these files. */
function commit(...paths) {
  git('init', '--quiet');
  git('config', 'user.name', 'Test Person');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.autocrlf', 'false');
  for (const path of paths) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), 'x\n');
  }
  git('add', '--force', '--all');
  git('commit', '--quiet', '--allow-empty', '--no-verify', '-m', 'test');
}

function run() {
  const args = [join(SCRIPTS, 'check-app-only.mjs'), root];
  const result = spawnSync(process.execPath, args, { env, encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

const FORBIDDEN = [
  'docs/x.md',
  'docs/é one two.md',
  '.agents/skills/x/SKILL.md',
  '.claude/settings.json',
  'AGENTS.md',
  'CLAUDE.md',
  'GLOSSARY.md',
  'skills-lock.json',
  ...[
    'check-domain-contract-map.mjs',
    'check-trailers.mjs',
    'check-trailers.test.mjs',
    'context-size-hook.test.mjs',
    'contract-map-baseline.json',
    'contract-map-homes.mjs',
    'contract-map-shared.mjs',
    'contract-map.test.mjs',
    'no-stuck-prompts-hook.test.mjs',
    'tsc-build-mode-hook.test.mjs',
    'worktree.ps1',
  ].map((name) => `scripts/${name}`),
];

const ALLOWED = [
  'README.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  '.github/PULL_REQUEST_TEMPLATE.md',
  'src/db/notes.md',
  'src/docs/x.md',
  'src/AGENTS.md',
  'scripts/check.mjs',
];

describe('check-app-only', () => {
  for (const path of FORBIDDEN) {
    it(`fails on ${path} and names it`, () => {
      commit('README.md', path);
      const { code, out } = run();
      assert.equal(code, 1, out);
      assert.ok(out.includes(`  ${path}\n`), out);
      assert.match(out, /belong on the branch dev, not on master/);
    });
  }

  it('names every file it finds, not only the first', () => {
    commit('README.md', 'docs/a.md', 'docs/b.md', 'CLAUDE.md');
    const { code, out } = run();
    assert.equal(code, 1, out);
    for (const path of ['docs/a.md', 'docs/b.md', 'CLAUDE.md']) {
      assert.ok(out.includes(`  ${path}\n`), out);
    }
    assert.doesNotMatch(out, /README/);
  });

  it('passes on the files of the app', () => {
    commit(...ALLOWED);
    const { code, out } = run();
    assert.equal(code, 0, out);
    assert.equal(out, '');
  });

  it('fails when the commit holds no file', () => {
    commit();
    const { code, out } = run();
    assert.equal(code, 1, out);
    assert.match(out, /nothing was checked/);
  });

  it('fails when the folder is no git repository', () => {
    const { code, out } = run();
    assert.equal(code, 1, out);
    assert.match(out, /not a git repository[\s\S]*nothing was checked/);
  });

  it('runs in the `light` job of the CI workflow before the install, on every change', () => {
    const workflow = readFileSync(join(SCRIPTS, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
    const light = workflow.replace(/\r\n/g, '\n').split(/^ {2}light:\n/m)[1];
    assert.ok(light, 'ci.yml has no job `light`');
    const steps = light.split(/^ {2}\S/m)[0].split(/^ {6}- /m);
    const at = (text) => steps.findIndex((step) => step.includes(text));
    const check = at('run: node scripts/check-app-only.mjs\n');
    assert.ok(check > 0, '`light` never runs check-app-only.mjs');
    assert.ok(at('name: Set up Node\n') < check, 'the step stands before "Set up Node"');
    assert.ok(check < at('name: Install dependencies\n'), 'the step stands after the install');
    assert.doesNotMatch(steps[check], /^\s*if:/m);
  });
});
