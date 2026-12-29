// Tests for check-avoided-words, run with `node --test scripts`. Each test runs the real
// script on a temporary folder with its own word list, and its own GLOSSARY.md if it needs one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-avoided-words.mjs');
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-words-'));
  putList();
  put('src/shared/clean.ts', "export const DEVICE_TEXT = 'This device';\n");
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function put(path, text) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

/** Writes the word list: "Phone" and "Title rule" are checked, unless `changed` says otherwise. */
function putList(changed = {}) {
  const list = { checked: ['Phone', 'Title rule'], skipped: {}, allowed: {}, ...changed };
  put('scripts/avoided-words.json', JSON.stringify(list));
}

function run() {
  const result = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

function assertPasses() {
  const { code, out } = run();
  assert.equal(code, 0, out);
  return out;
}

/** Red by its own words, not by a crash, and the output holds every one of `parts`. */
function assertFails(...parts) {
  const { code, out } = run();
  assert.equal(code, 1, out);
  assert.doesNotMatch(out, /^\s+at .+:\d+:\d+\)?$/m, 'the script crashed');
  const shown = out.replaceAll('\\', '/').toLowerCase();
  for (const part of parts) {
    assert.ok(shown.includes(part.toLowerCase()), `no "${part}" in: ${out}`);
  }
}

describe('check-avoided-words: visible texts', () => {
  // Name, file, code, and the text and the word that the output must name.
  const HITS = [
    ['a const', 'src/domain/a.ts', "export const A = 'Phone bill';\n", 'Phone bill'],
    [
      'JSX text',
      'src/features/x/A.tsx',
      'export const A = () => <p>Your phone</p>;\n',
      'Your phone',
    ],
    [
      'a template',
      'src/app/a.ts',
      'export const a = (n: string) => `Phone of ${n}`;\n',
      'Phone of',
    ],
    [
      'the end of a template',
      'src/app/a.ts',
      'export const a = (n: string) => `${n} phone`;\n',
      'phone',
    ],
    [
      'a template without a value',
      'src/app/a.ts',
      'export const A = `Phone bill`;\n',
      'Phone bill',
    ],
    ['the plural', 'src/shared/a.ts', "export const A = 'Phones';\n", 'Phones'],
    [
      'a label',
      'src/components/domain/A.tsx',
      'export const A = () => <i title="Phone" />;\n',
      'Phone',
    ],
    ['two words', 'src/domain/a.ts', "export const A = 'New title rules';\n", 'New title rules'],
  ];
  for (const [name, path, code, text] of HITS) {
    it(`fails on an avoided word in ${name}, and names the file and the text`, () => {
      put(path, code);
      assertFails(path, text);
    });
  }

  const FINE = [
    ['a longer word', 'src/domain/a.ts', "export const A = 'Microphone';\n"],
    ['a hyphen before it', 'src/domain/a.ts', "export const A = 'Auto-title rules & defaults';\n"],
    ['a hyphen after it', 'src/domain/a.ts', "export const A = 'Phone-like things';\n"],
    ['a lower-case literal', 'src/domain/a.ts', "export const A = 'phone';\n"],
    ['a test folder', 'src/domain/__tests__/a.ts', "export const A = 'Phone';\n"],
    ['a test file', 'src/domain/a.test.ts', "export const A = 'Phone';\n"],
    ['an import path', 'src/domain/a.ts', "import { a } from 'Phone';\nexport const A = a;\n"],
    ['a type', 'src/domain/a.ts', "export type A = 'Phone';\n"],
    ['a class name', 'src/app/A.tsx', 'export const A = () => <i className="Phone" />;\n'],
    ['a data attribute', 'src/app/A.tsx', 'export const A = () => <i data-kind="Phone" />;\n'],
    ['a folder it does not read', 'src/db/a.ts', "export const A = 'Phone';\n"],
  ];
  for (const [name, path, code] of FINE) {
    it(`passes on ${name}`, () => {
      put(path, code);
      assertPasses();
    });
  }
});

describe('check-avoided-words: the word list', () => {
  it('fails when avoided-words.json is missing', () => {
    rmSync(join(root, 'scripts'), { recursive: true });
    assertFails('avoided-words.json');
  });

  it('passes on an allowed text, with each run of spaces made one', () => {
    putList({ allowed: { 'Phone bill': 'a kind of bill' } });
    put('src/app/A.tsx', 'export const A = () => (\n  <p>\n    Phone\n    bill\n  </p>\n);\n');
    assertPasses();
  });

  it('allows only the exact text, case included', () => {
    putList({ allowed: { 'Phone bill': 'a kind of bill' } });
    put('src/app/a.ts', "export const A = 'Phone bill';\n");
    assertPasses();
    put('src/app/b.ts', "export const B = 'Phone Bill';\n");
    assertFails('src/app/b.ts');
    put('src/app/b.ts', "export const B = 'Phone bill due';\n");
    assertFails('src/app/b.ts', 'Phone bill due');
  });

  it('fails on an allowed text that is not in the app any more', () => {
    putList({ allowed: { 'Phone bill': 'a kind of bill' } });
    assertFails('Phone bill');
  });

  it('fails on an empty reason, for an allowed text and for a skipped word', () => {
    put('src/app/a.ts', "export const A = 'Phone bill';\n");
    putList({ allowed: { 'Phone bill': '' } });
    assertFails('Phone bill', 'reason');
    putList({ checked: ['Title rule'], skipped: { Phone: '' } });
    assertFails('Phone', 'reason');
  });

  it('passes on a skipped word that has a reason', () => {
    put('src/app/a.ts', "export const A = 'Phone bill';\n");
    putList({ checked: ['Title rule'], skipped: { Phone: 'has another right use' } });
    assertPasses();
  });

  it('fails on a word that is both checked and skipped, whatever its case', () => {
    putList({ skipped: { phone: 'has another right use' } });
    assertFails('phone');
  });

  it('fails when src/ is empty, so a wrong folder is never green', () => {
    rmSync(join(root, 'src'), { recursive: true });
    mkdirSync(join(root, 'src'));
    assertFails();
  });
});

describe('check-avoided-words: GLOSSARY.md', () => {
  const putGlossary = (words) =>
    put('GLOSSARY.md', `**Device**:\nOne browser on one machine.\n_Avoid_: ${words}\n`);

  it('passes when both hold the same words, ignoring case and text in brackets', () => {
    putList({ skipped: { tab: 'a browser tab' } });
    putGlossary('phone (once, or twice), Title rule, Tab');
    assert.doesNotMatch(assertPasses(), /not compared/i);
  });

  it('fails on a glossary word that is in neither list', () => {
    putGlossary('Phone, Title rule, Gadget');
    assertFails('Gadget');
  });

  it('fails on a checked or a skipped word that the glossary does not have', () => {
    putGlossary('Phone');
    assertFails('Title rule');
    putList({ checked: ['Phone'], skipped: { gadget: 'has another right use' } });
    assertFails('gadget');
  });

  it('passes without a GLOSSARY.md, and says the list was not compared', () => {
    const out = assertPasses();
    assert.match(out, /GLOSSARY\.md/);
    assert.match(out, /not compared/i);
  });
});
