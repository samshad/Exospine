// Fails when the same SQL statement is written in two places under src/. A query
// or write lives once, in one repository function, and every caller uses it.
// Every string and template literal is read with the TypeScript parser, so comments,
// nested templates and either quote style never hide a statement. Statements are
// compared with whitespace collapsed and `${...}` parts blanked; test files and
// src/db/testing are skipped. Fails too when src/ holds no file to scan.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(process.argv[2] ?? process.cwd());
const SKIP_DIRS = new Set(['__tests__', 'testing']);
const STATEMENT =
  /^(SELECT\b[\s\S]*\bFROM\b|INSERT\b[\s\S]*\bINTO\b|UPDATE\s+\S+\s+SET\b|DELETE\s+FROM\b)/;

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(path);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path;
  }
}

/** Every string and template literal in the file; a template's `${...}` parts read as `${}`. */
function literals(file) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    false,
    kind,
  );
  const found = [];
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.push(node.text);
    else if (ts.isTemplateExpression(node))
      found.push(
        node.head.text + node.templateSpans.map((span) => `\${}${span.literal.text}`).join(''),
      );
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const normalise = (sql) => sql.replace(/\s+/g, ' ').trim();

let scanned = 0;
const seen = new Map();
for (const file of walk(join(root, 'src'))) {
  scanned += 1;
  for (const literal of literals(file)) {
    const sql = normalise(literal);
    if (!STATEMENT.test(sql)) continue;
    const files = seen.get(sql) ?? [];
    files.push(relative(root, file));
    seen.set(sql, files);
  }
}

if (scanned === 0) {
  console.error('No .ts or .tsx files found under src: nothing was checked.');
  process.exit(1);
}

const copies = [...seen].filter(([, files]) => files.length > 1);
if (copies.length > 0) {
  console.error(
    'The same SQL is written more than once. Keep one repository function and call it:',
  );
  for (const [sql, files] of copies) console.error(`  ${sql}\n    in ${files.join(', ')}`);
  process.exit(1);
}
