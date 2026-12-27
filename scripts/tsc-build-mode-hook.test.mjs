// Tests for .claude/hooks/tsc-build-mode.mjs, run with `node --test scripts`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.claude',
  'hooks',
  'tsc-build-mode.mjs',
);

function run(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  const result = spawnSync(process.execPath, [HOOK], { input, encoding: 'utf8' });
  return { code: result.status, err: result.stderr };
}

describe('tsc-build-mode hook', () => {
  const denied = {
    'npx tsc --noEmit': 'npx tsc --noEmit',
    'tsc -p .': 'npx tsc --noEmit -p .',
    'tsc -p tsconfig.json': 'npx tsc -p tsconfig.json',
    'bare tsc after cd': 'cd .worktrees/x && tsc --noEmit',
    'tsc from .bin': 'node_modules/.bin/tsc --noEmit',
    'npm exec tsc': 'npm exec -- tsc --noEmit',
  };
  for (const [name, command] of Object.entries(denied)) {
    it(`denies ${name}`, () => {
      const result = run(command);
      assert.equal(result.code, 2);
      assert.match(result.err, /npm run typecheck/);
    });
  }

  const allowed = {
    'npm run typecheck': 'npm run typecheck',
    'tsc -b': 'npx tsc -b',
    'tsc --build --noEmit': 'npx tsc --build --noEmit',
    'tsc -p tsconfig.app.json': 'npx tsc -p tsconfig.app.json --noEmit',
    'tsc in a grep': 'git log --oneline --grep tsc',
    'tsc in a path': 'cat .tmp/tsc-out.log',
  };
  for (const [name, command] of Object.entries(allowed)) {
    it(`allows ${name}`, () => {
      assert.equal(run(command).code, 0);
    });
  }
});
