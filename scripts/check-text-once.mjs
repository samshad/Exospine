// Fails when the same user-facing text is written in two modules under src/.
// A text lives once, in one module, and every caller imports it.
// Reads each top-level `const` (exported or not) with the TypeScript parser and
// collects the string literals in its value (object values and array items too,
// never property keys), plus the literals each top-level function returns, so a
// private const or a function wrapper is no way around the rule. A literal counts as
// user-facing when it starts with a capital letter and holds a lowercase letter,
// such as 'Skip' or 'Only this one'; a PascalCase name such as 'DataBackupPage' does
// not. Test files and src/db/dev are skipped, and so are the generic UI labels in
// IGNORED (Save, Cancel and the like), which many screens share. Fails too when
// src/ holds no file.
// scripts/text-once-baseline.json maps each accepted copy to
// `same word, different job: <reason>` or `real copy: <the one home it should move
// to>`; any other value fails. It only shrinks: an entry no longer copied fails as
// stale. Texts typed inline are not scanned: JSX text between tags, and, outside the
// consts above, whatever a function does not return (its parameter defaults too).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(process.argv[2] ?? process.cwd());
const SKIP_DIRS = new Set(['__tests__', 'dev']);
const USER_FACING = /^[A-Z][\s\S]*[a-z]/;
const BASELINE_VALUE = /^(same word, different job|real copy): \S/;
const IGNORED = new Set([
  'Save',
  'Cancel',
  'Delete',
  'Edit',
  'Close',
  'None',
  'OK',
  'Done',
  'Back',
  'Add',
  'Remove',
  'Retry',
  'Undo',
  'Yes',
  'No',
  'Next',
]);

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(path);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path;
  }
}

// A component or module name passed as a string, such as 'DataBackupPage'.
const PASCAL_NAME = /^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+$/;

/** The user-facing string literals in the file's top-level consts and function returns. */
function moduleTexts(file) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    false,
    kind,
  );
  const found = new Set();
  const visit = (node) => {
    if (ts.isPropertyAssignment(node)) return visit(node.initializer);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const text = node.text.replace(/\s+/g, ' ').trim();
      if (USER_FACING.test(text) && !IGNORED.has(text) && !PASCAL_NAME.test(text)) found.add(text);
      return;
    }
    // Types and property-access keys hold no text a person reads.
    if (ts.isTypeNode(node) || ts.isElementAccessExpression(node)) return;
    ts.forEachChild(node, visit);
  };
  // A function's own returns, not those of callbacks nested inside it.
  const returns = (node) => {
    if (ts.isReturnStatement(node)) {
      if (node.expression) visit(node.expression);
    } else if (!ts.isFunctionLike(node)) ts.forEachChild(node, returns);
  };
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.body) returns(statement.body);
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.initializer) visit(declaration.initializer);
    }
  }
  return found;
}

let scanned = 0;
const seen = new Map();
for (const file of walk(join(root, 'src'))) {
  scanned += 1;
  for (const text of moduleTexts(file)) {
    const files = seen.get(text) ?? [];
    files.push(relative(root, file).replaceAll('\\', '/'));
    seen.set(text, files);
  }
}

if (scanned === 0) {
  console.error('No .ts or .tsx files found under src: nothing was checked.');
  process.exit(1);
}

const baselinePath = join(root, 'scripts', 'text-once-baseline.json');
const entries = existsSync(baselinePath)
  ? Object.entries(JSON.parse(readFileSync(baselinePath, 'utf8')))
  : [];
const baseline = entries.map(([text]) => text);
const unjudged = entries.filter(
  ([, value]) => typeof value !== 'string' || !BASELINE_VALUE.test(value),
);
const copied = new Set();
const copies = [...seen].filter(([text, files]) => {
  if (files.length < 2) return false;
  copied.add(text);
  return !baseline.includes(text);
});
const stale = baseline.filter((text) => !copied.has(text));
if (unjudged.length > 0) {
  console.error(
    'Entries in scripts/text-once-baseline.json need a class and a reason, as "same word, different job: <reason>" or "real copy: <home>":',
  );
  for (const [text, value] of unjudged) console.error(`  '${text}': ${JSON.stringify(value)}`);
}
if (stale.length > 0) {
  console.error(
    'Stale entries in scripts/text-once-baseline.json (no longer copied); remove them:',
  );
  for (const text of stale) console.error(`  '${text}'`);
}
if (copies.length > 0) {
  console.error('The same text is written in more than one module. Keep one and import it:');
  for (const [text, files] of copies) console.error(`  '${text}'\n    in ${files.join(', ')}`);
}
if (unjudged.length > 0 || copies.length > 0 || stale.length > 0) process.exit(1);
