// Tests for check-domain-contract-map, run with `node --test scripts/contract-map.test.mjs`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-map-'));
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

describe('check-domain-contract-map', () => {
  const domainMap = (rows) =>
    `### Domain rules (\`src/domain/\`)\n\n| Area | Holds |\n| --- | --- |\n${rows}\n\n### Tables\n`;
  // The check fails on a map with no home, so every map here holds one right home.
  const map = (rows) => {
    put('src/shared/home.ts', 'export const atHome = 1;\n');
    return `${domainMap(rows)}\n| \`atHome\` (\`shared/home.ts\`) |\n`;
  };

  it('passes when every domain folder has a row', () => {
    put('src/domain/money/index.ts', '');
    put('src/domain/goals/index.ts', '');
    put('src/domain/__tests__/a.test.ts', '');
    put('docs/ROADMAP.md', map('| `money` | Money |\n| `goals`, `loans` | Progress |'));
    assert.equal(run('check-domain-contract-map.mjs').code, 0);
  });

  it('fails and names a folder with no row', () => {
    put('src/domain/money/index.ts', '');
    put('src/domain/budgets/index.ts', '');
    put('docs/ROADMAP.md', map('| `money` | Money |'));
    const result = run('check-domain-contract-map.mjs');
    assert.equal(result.code, 1);
    assert.match(result.out, /budgets/);
  });

  describe('shared names', () => {
    const base = () => {
      put(
        'src/domain/dates/index.ts',
        'export type DateRange = { from: string };\nexport const today = 1;\n',
      );
      put('src/features/x.ts', "import { type DateRange } from '@/domain';\n");
    };

    it('fails and names a shared export missing from its row', () => {
      base();
      put('docs/ROADMAP.md', map('| `dates` | Civil Date |'));
      const result = run('check-domain-contract-map.mjs');
      assert.equal(result.code, 1);
      assert.match(result.out, /dates: DateRange/);
      assert.match(result.out, /backticks/);
    });

    it('passes when the shared name is backticked in its row', () => {
      base();
      put('docs/ROADMAP.md', map('| `dates` | `DateRange` |'));
      put('scripts/contract-map-baseline.json', '[]');
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
    });

    it('ignores exports nobody outside the domain imports', () => {
      base();
      put('docs/ROADMAP.md', map('| `dates` | `DateRange` |'));
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
    });

    it('passes a baselined name and fails a stale baseline entry', () => {
      base();
      put('docs/ROADMAP.md', map('| `dates` | Civil Date |'));
      put('scripts/contract-map-baseline.json', '["dates: DateRange"]');
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
      put('docs/ROADMAP.md', map('| `dates` | `DateRange` |'));
      const result = run('check-domain-contract-map.mjs');
      assert.equal(result.code, 1);
      assert.match(result.out, /Stale/);
    });
  });

  describe('shared helpers and db queries used by two features', () => {
    const roadmap = (names = '') =>
      `${map('| `dates` | Civil Date |')}\n### Shared helpers\n\n| Helper | By |\n| --- | --- |\n| ${names} | M2 |\n`;
    const base = () => {
      put('src/domain/dates/index.ts', '');
      put('src/shared/lib/load-status.ts', 'export function loadState() {}\n');
      put(
        'src/db/index.ts',
        "export {\n  type Other,\n  TRANSFER_GROUPS_BETWEEN as GROUPS,\n} from './repositories/x-repository';\nexport { useThing } from './hooks/use-thing';\n",
      );
      put('src/db/repositories/x-repository.ts', 'export const TRANSFER_GROUPS_BETWEEN = 1;\n');
      put('src/db/hooks/use-thing.ts', 'export const useThing = 1;\n');
    };
    const useIn = (feature, line) => put(`src/features/${feature}/a.ts`, `${line}\n`);
    const loadStateIn = (feature) =>
      useIn(feature, "import { loadState } from '@/shared/lib/load-status';");

    it('fails and names a shared/lib name two features import', () => {
      base();
      loadStateIn('books');
      loadStateIn('goals');
      put('docs/ROADMAP.md', roadmap('`lib/other`'));
      const result = run('check-domain-contract-map.mjs');
      assert.equal(result.code, 1);
      assert.match(result.out, /shared\/lib\/load-status: loadState/);
    });

    it('passes a name only one feature imports, even from two files', () => {
      base();
      loadStateIn('books');
      put('src/features/books/b.tsx', "import { loadState } from '@/shared/lib/load-status';\n");
      put('docs/ROADMAP.md', roadmap());
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
    });

    it('passes when the name is backticked in the contract map', () => {
      base();
      loadStateIn('books');
      loadStateIn('goals');
      put('docs/ROADMAP.md', roadmap('`lib/load-status` (`loadState(query)`)'));
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
    });

    it('fails a repository name two features import through the @/db barrel', () => {
      base();
      useIn('books', "import { GROUPS } from '@/db';");
      useIn('goals', "import { type Other, GROUPS } from '@/db';");
      useIn('loans', "import { useThing } from '@/db';");
      put('docs/ROADMAP.md', roadmap());
      const result = run('check-domain-contract-map.mjs');
      assert.equal(result.code, 1);
      assert.match(result.out, /db\/repositories\/x-repository: TRANSFER_GROUPS_BETWEEN/);
      assert.doesNotMatch(result.out, /useThing/);
    });

    it('fails a repository name imported by path from two features', () => {
      base();
      const line = "import { TRANSFER_GROUPS_BETWEEN } from '@/db/repositories/x-repository';";
      useIn('books', line);
      useIn('goals', line);
      put('docs/ROADMAP.md', roadmap());
      assert.match(run('check-domain-contract-map.mjs').out, /TRANSFER_GROUPS_BETWEEN/);
    });

    it('does not count src/app as a feature', () => {
      base();
      loadStateIn('books');
      put('src/app/page.tsx', "import { loadState } from '@/shared/lib/load-status';\n");
      put('docs/ROADMAP.md', roadmap());
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
    });

    it('passes a baselined name and fails it once stale', () => {
      base();
      loadStateIn('books');
      loadStateIn('goals');
      put('docs/ROADMAP.md', roadmap());
      put('scripts/contract-map-baseline.json', '["shared/lib/load-status: loadState"]');
      assert.equal(run('check-domain-contract-map.mjs').code, 0);
      put('docs/ROADMAP.md', roadmap('`loadState`'));
      const result = run('check-domain-contract-map.mjs');
      assert.equal(result.code, 1);
      assert.match(result.out, /Stale/);
    });
  });

  describe('homes', () => {
    const check = (row) => {
      put('src/domain/money/index.ts', '');
      put('docs/ROADMAP.md', domainMap(`| \`money\` | ${row} |`));
      return run('check-domain-contract-map.mjs');
    };

    it('passes a name and a call that their files export', () => {
      put('src/shared/lib/a.ts', 'export function total() {}\n');
      put('src/shared/lib/b.tsx', 'const inner = 1;\nexport { inner as Outer };\n');
      const result = check('`total(rows)` (`lib/a.ts`), `Outer` (`src/shared/lib/b.tsx`, a View)');
      assert.equal(result.out, '');
      assert.equal(result.code, 0);
    });

    it('fails a name its file uses but does not export, with line, name, path and fix', () => {
      put('src/shared/lib/old.ts', "import { moved } from './new';\nexport const x = moved;\n");
      put('src/shared/lib/new.ts', 'export const moved = 1;\n');
      const result = check('`moved` (`lib/old.ts`)');
      assert.equal(result.code, 1);
      assert.match(
        result.out,
        /docs\/ROADMAP\.md:5: `moved` \(`lib\/old\.ts`\): this file does not export the name/,
      );
      assert.match(result.out, /Fix: write the file that exports the name now/);
    });

    it('fails a file that does not exist, also when a longer file name ends the same', () => {
      put('src/shared/lib/my-gone.ts', 'export const total = 1;\n');
      const result = check('`total` (`gone.ts`)');
      assert.equal(result.code, 1);
      assert.match(
        result.out,
        /ROADMAP\.md:5: `total` \(`gone\.ts`\): no file under src\/ ends with this path/,
      );
    });

    it('fails a map in which no home can be read', () => {
      put('src/shared/lib/a.ts', 'export const total = 1;\n');
      const result = check('`total` in `lib/a.ts`');
      assert.equal(result.code, 1);
      assert.match(result.out, /no home .* none checked/);
    });

    it('never writes a wrong home into the baseline', () => {
      check('`total` (`gone.ts`)');
      mkdirSync(join(root, 'scripts'));
      const script = join(SCRIPTS, 'check-domain-contract-map.mjs');
      spawnSync(process.execPath, [script, root, '--write-baseline']);
      const written = readFileSync(join(root, 'scripts', 'contract-map-baseline.json'), 'utf8');
      assert.deepEqual(JSON.parse(written), []);
    });
  });
});
