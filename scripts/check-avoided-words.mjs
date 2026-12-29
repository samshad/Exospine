// Fails when visible text under src/ holds a word GLOSSARY.md says to avoid.
// Reads .ts and .tsx in src/app, src/features, src/components/domain, src/domain and
// src/shared with the TypeScript parser. A missing folder is skipped; no file in all
// fails. Test files, imports, types and the JSX attributes in SKIPPED_ATTRIBUTES (and
// every data-*) are not read.
// Visible text is: every JSX text; every piece of a template with `${}`; and a string
// literal, or a template without `${}`, that starts with a capital letter and holds a
// lowercase letter. Lower-case literals are not seen. One text is the whole literal,
// JSX text or template piece, trimmed, each run of whitespace made one space.
// A word matches whole, in any case, with an optional final "s"; a hyphen is part of
// a word, so "title rule" is not in "Auto-title rules".
// scripts/avoided-words.json holds three lists:
//   checked: the avoided words that must not show;
//   skipped: word to reason, an ordinary word that has another right use;
//   allowed: exact visible text (case included) to reason, an accepted text with a
//     checked word. An entry that is no longer a visible text fails as stale.
// GLOSSARY.md is on `dev` only. Where it is there, every word of its `_Avoid_:` lines
// must be in checked or skipped, and every listed word must be on such a line.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(process.argv[2] ?? process.cwd());
const FOLDERS = ['app', 'features', 'components/domain', 'domain', 'shared'];
const SKIPPED_ATTRIBUTES = new Set([
  'className',
  'id',
  'name',
  'type',
  'role',
  'variant',
  'size',
  'key',
  'htmlFor',
  'to',
]);
const USER_FACING = /^[A-Z][\s\S]*[a-z]/;
const LIST_PATH = 'scripts/avoided-words.json';

function fail(message) {
  console.error(message);
  process.exit(1);
}

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') yield* walk(path);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path;
  }
}

const normalise = (text) => text.replace(/\s+/g, ' ').trim();

function isSkippedAttribute(node) {
  if (!ts.isJsxAttribute(node) || !ts.isIdentifier(node.name)) return false;
  return SKIPPED_ATTRIBUTES.has(node.name.text) || node.name.text.startsWith('data-');
}

/** Nodes that hold module paths or types, never text a person reads. */
function holdsNoText(node) {
  return (
    ts.isImportDeclaration(node) ||
    ts.isImportEqualsDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isTypeNode(node) ||
    (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) ||
    isSkippedAttribute(node)
  );
}

/** The visible texts of one file. */
function visibleTexts(file) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    false,
    kind,
  );
  const found = new Set();
  const add = (raw) => {
    const text = normalise(raw);
    if (text) found.add(text);
  };
  const visit = (node) => {
    if (holdsNoText(node)) return;
    // The module path of `export ... from` is not text; the rest of an export may be.
    if (ts.isExportDeclaration(node)) return;
    if (ts.isJsxText(node)) return add(node.text);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (USER_FACING.test(normalise(node.text))) add(node.text);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      add(node.head.text);
      for (const span of node.templateSpans) {
        visit(span.expression);
        add(span.literal.text);
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found;
}

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function readLists() {
  const path = join(root, LIST_PATH);
  if (!existsSync(path)) fail(`${LIST_PATH} is missing: there is no word list to check.`);
  let lists;
  try {
    lists = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`${LIST_PATH} is not valid JSON: ${error.message}`);
  }
  const { checked, skipped, allowed } = lists ?? {};
  const words = Array.isArray(checked) && checked.every((word) => normalise(String(word)));
  if (!words || !isRecord(skipped) || !isRecord(allowed)) {
    fail(`${LIST_PATH} needs "checked" (a list of words), "skipped" and "allowed" (objects).`);
  }
  return { checked: checked.map(String), skipped, allowed };
}

/** The words of the `_Avoid_:` lines, without the notes in brackets. */
function glossaryWords(path) {
  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.startsWith('_Avoid_:'))
    .flatMap((line) =>
      line
        .slice('_Avoid_:'.length)
        .replace(/\([^)]*\)/g, '')
        .split(','),
    )
    .map(normalise)
    .filter(Boolean);
}

const { checked, skipped, allowed } = readLists();
const problems = [];

for (const [list, entries] of Object.entries({ skipped, allowed })) {
  for (const [key, reason] of Object.entries(entries)) {
    if (typeof reason !== 'string' || !reason.trim()) {
      problems.push(`${list} in ${LIST_PATH} needs a reason: '${key}'`);
    }
  }
}

const checkedLower = new Set(checked.map((word) => word.toLowerCase()));
const skippedLower = new Set(Object.keys(skipped).map((word) => word.toLowerCase()));
for (const word of checkedLower) {
  if (skippedLower.has(word)) problems.push(`'${word}' is in both "checked" and "skipped".`);
}

const patterns = checked.map((word) => {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [word, new RegExp(`(?<![\\w-])${escaped}s?(?![\\w-])`, 'i')];
});

let scanned = 0;
const seen = new Set();
for (const folder of FOLDERS) {
  for (const file of walk(join(root, 'src', folder))) {
    scanned += 1;
    for (const text of visibleTexts(file)) {
      seen.add(text);
      if (Object.hasOwn(allowed, text)) continue;
      for (const [word, pattern] of patterns) {
        if (!pattern.test(text)) continue;
        const name = relative(root, file).replaceAll('\\', '/');
        problems.push(`${name}: '${text}' holds the avoided word '${word}'.`);
      }
    }
  }
}

if (scanned === 0) {
  problems.push('No .ts or .tsx files found in the folders to read: nothing was checked.');
}
for (const text of Object.keys(allowed)) {
  if (!seen.has(text)) {
    problems.push(`Stale "allowed" entry (no such visible text); remove it: '${text}'`);
  }
}

const glossaryPath = join(root, 'GLOSSARY.md');
const compared = existsSync(glossaryPath);
if (compared) {
  const glossary = glossaryWords(glossaryPath);
  const glossaryLower = new Set(glossary.map((word) => word.toLowerCase()));
  for (const word of new Map(glossary.map((word) => [word.toLowerCase(), word])).values()) {
    const lower = word.toLowerCase();
    if (!checkedLower.has(lower) && !skippedLower.has(lower)) {
      problems.push(`GLOSSARY.md avoids '${word}': add it to "checked" or "skipped".`);
    }
  }
  for (const word of [...checked, ...Object.keys(skipped)]) {
    if (!glossaryLower.has(word.toLowerCase())) {
      problems.push(`'${word}' is listed but GLOSSARY.md no longer avoids it.`);
    }
  }
}

const note = compared
  ? 'the list was compared with GLOSSARY.md'
  : 'GLOSSARY.md is not here, so the list was not compared with it';
if (problems.length > 0) {
  console.error(`Avoided words check failed (${note}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(
  `No avoided word shows in ${scanned} files: ${checked.length} words checked, ` +
    `${Object.keys(skipped).length} skipped, ${Object.keys(allowed).length} texts allowed; ${note}.`,
);
