import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { SYNCED_BACKUP_TABLES } from '@/domain';
import { dbSourcePath } from '@/test/db-source-path';
import { SET_STAMP, upsertStamp } from '../repositories/sql-fragment';

/**
 * Stamp rule (docs/ARCHITECTURE.md): a write that changes a row moves its
 * `updated_at` forward with `MAX(<now>, <stored> + 1)`, so a fast clock on
 * another Device can never make the change look older than the stored row.
 * So every `UPDATE` of a synced table, and every `DO UPDATE SET`, fills in
 * `SET_STAMP` or `upsertStamp(...)`.
 */
const sources = import.meta.glob<string>('../repositories/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const ASSIGNMENT = /(?<!\.)\bupdated_at\s*=(?!\s*MAX\()/g;

function offenders(): string[] {
  return Object.entries(sources).flatMap(([path, text]) =>
    [...text.matchAll(ASSIGNMENT)].map((match) => {
      const line = text.slice(0, match.index).split('\n').length;
      return `${dbSourcePath(path)}:${String(line)}`;
    }),
  );
}

/** Each excuses exactly one unstamped statement of its declaration. */
const EXCEPTIONS: readonly (readonly [string, string])[] = [
  [
    'dropUndoneGoalLinkStatement (src/db/repositories/bulk-statements.ts)',
    'The same batch has just stamped the row',
  ],
  [
    'dropUnfitGoalLinkStatement (src/db/repositories/recently-deleted-goal-statements.ts)',
    'Runs right after the Entry is put back in the same batch',
  ],
  [
    'dropGoneBudgetLinkStatement (src/db/repositories/recently-deleted-budget-statements.ts)',
    'Runs right after the Entry is put back in the same batch',
  ],
  [
    'convertToTransferStatements (src/db/repositories/transfer-statements.ts)',
    'Clears the tax of a converted Entry: the same batch has just stamped the row',
  ],
  [
    'saveBudgetStatement (src/db/repositories/budgets-repository.ts)',
    'Stamped by its own MAX(?, updated_at + 1, ...), with one more value in the MAX',
  ],
];

interface Unstamped {
  /** The top-level declaration and its file; no line, so a list of these does not go stale. */
  readonly name: string;
  readonly line: number;
}

const SYNCED: ReadonlySet<string> = new Set(SYNCED_BACKUP_TABLES);

const TABLE = String.raw`["\[\x60]?(\$\{|\w+)`;
const WRITE = new RegExp(
  String.raw`\b(DO\s+UPDATE\s+SET\b)|\bUPDATE\s+(?:OR\s+\w+\s+)?${TABLE}`,
  'gi',
);
const INSERT = new RegExp(String.raw`\bINSERT\s+(?:OR\s+\w+\s+)?INTO\s+${TABLE}`, 'gi');
const NEXT_STATEMENT =
  /;|\bINSERT\s+(?:OR\s+\w+\s+)?INTO\b|\bDELETE\s+FROM\b|\bDO\s+UPDATE\s+SET\b|\bUPDATE\s+(?:OR\s+\w+\s+)?(?:\w+|\$\{[^}]*\})\s+SET\b/i;
const STAMP = /\$\{\s*(?:SET_STAMP\s*\}|upsertStamp\()/;

/** A table filled in by code, or one that cannot be found, counts as synced. */
const isSynced = (table: string | undefined): boolean =>
  table === undefined || table === '${' || SYNCED.has(table.toLowerCase());

/** Where in the statement text each write of a synced table lacks its own stamp. */
function unstampedAt(statement: string, canFillIn: boolean): number[] {
  return [...statement.matchAll(WRITE)].flatMap((match) => {
    const table = match[1]
      ? [...statement.slice(0, match.index).matchAll(INSERT)].at(-1)?.[1]
      : match[2];
    if (!isSynced(table)) return [];
    const rest = statement.slice(match.index + match[0].length);
    const end = NEXT_STATEMENT.exec(rest)?.index ?? rest.length;
    return canFillIn && STAMP.test(rest.slice(0, end)) ? [] : [match.index];
  });
}

/** The node's source with its comments blanked out, every other character where it was. */
function withoutComments(node: ts.Node, source: ts.SourceFile): string {
  const start = node.getStart(source);
  let text = source.text.slice(start, node.end);
  const blank = (from: number, to: number): void => {
    const gap = text.slice(from, to).replace(/[^\n]/g, ' ');
    text = text.slice(0, from) + gap + text.slice(to);
  };
  const visit = (child: ts.Node): void => {
    const children = child.getChildren(source);
    if (children.length > 0) {
      children.forEach(visit);
      return;
    }
    const from = Math.max(child.pos, start);
    const to = child.getStart(source);
    if (to > from) blank(from - start, to - start);
  };
  visit(node);
  return text;
}

const isLiteral = (node: ts.Node): boolean =>
  ts.isTemplateExpression(node) ||
  ts.isNoSubstitutionTemplateLiteral(node) ||
  ts.isStringLiteral(node);

/** The top-level functions and consts of a file, each with its name. */
function declarations(source: ts.SourceFile): (readonly [string, ts.Node])[] {
  return source.statements.flatMap((statement): (readonly [string, ts.Node])[] => {
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.map((declaration) => [
        declaration.name.getText(source),
        declaration,
      ]);
    }
    const name =
      ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)
        ? statement.name?.text
        : undefined;
    return [[name ?? '(unnamed)', statement]];
  });
}

/** Each statement is an outermost literal, so nested template text is read once, inside it. */
function unstamped(files: Readonly<Record<string, string>>): Unstamped[] {
  return Object.entries(files).flatMap(([path, text]) => {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const file = dbSourcePath(path);
    return declarations(source).flatMap(([declarationName, declaration]) => {
      const found: Unstamped[] = [];
      const visit = (node: ts.Node): void => {
        if (!isLiteral(node)) {
          ts.forEachChild(node, visit);
          return;
        }
        const statement = withoutComments(node, source);
        // In plain quotes `${SET_STAMP}` is only text, so nothing is stamped.
        for (const at of unstampedAt(statement, !ts.isStringLiteral(node))) {
          const position = node.getStart(source) + at;
          found.push({
            name: `${declarationName} (${file})`,
            line: source.getLineAndCharacterOfPosition(position).line + 1,
          });
        }
      };
      visit(declaration);
      return found;
    });
  });
}

/** What is left after each exception took one offender, and the exceptions that found none. */
function judge(found: readonly Unstamped[], exceptions: typeof EXCEPTIONS) {
  const unlisted = [...found];
  const stale = exceptions.flatMap(([name, reason]) => {
    const at = unlisted.findIndex((offender) => offender.name === name);
    if (at === -1) return [`${name}: ${reason}`];
    unlisted.splice(at, 1);
    return [];
  });
  return {
    unlisted: unlisted.map(({ name, line }) => `${name}, line ${String(line)}`),
    stale,
  };
}

describe('updated_at stamp rule', () => {
  it('finds repository files to scan', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(0);
  });

  it('ignores qualified WHERE comparisons on updated_at and flags unqualified assignments', () => {
    expect('WHERE e.updated_at = ?'.match(ASSIGNMENT)).toBeNull();
    expect('AND entries.updated_at = ?'.match(ASSIGNMENT)).toBeNull();
    expect('SET updated_at = MAX(?, updated_at + 1)'.match(ASSIGNMENT)).toBeNull();
    expect('SET updated_at = ?'.match(ASSIGNMENT)).toEqual(['updated_at =']);
  });

  it('stamps every updated_at assignment with MAX(..., updated_at + 1)', () => {
    expect(offenders()).toEqual([]);
  });

  it('pins the two stamps', () => {
    expect(SET_STAMP).toBe('updated_at = MAX(?, updated_at + 1)');
    expect(upsertStamp('entries')).toBe(
      'updated_at = MAX(excluded.updated_at, entries.updated_at + 1)',
    );
  });

  it('stamps every UPDATE of a synced table and every DO UPDATE SET', () => {
    expect(
      judge(unstamped(sources), EXCEPTIONS).unlisted,
      'These writes change a synced row and leave its updated_at: fill in SET_STAMP or upsertStamp',
    ).toEqual([]);
  });

  it('lists no exception that matches nothing', () => {
    expect(
      judge(unstamped(sources), EXCEPTIONS).stale,
      'These exceptions match no unstamped statement: take them out of the list',
    ).toEqual([]);
  });
});

describe('stamp scan, over made-up sources', () => {
  const PATH = '../repositories/made-up.ts';
  const NAME = 'write (src/db/repositories/made-up.ts)';
  const scan = (body: string) => unstamped({ [PATH]: `const write = () => ${body};` });
  const names = (body: string) => scan(body).map(({ name }) => name);
  const UPSERT = 'INSERT INTO entries (id) VALUES (?) ON CONFLICT (id) DO UPDATE SET';

  it.each([
    '`UPDATE entries SET title = ?`',
    "'UPDATE entries SET title = ?'",
    '"update Entries set title = ?"',
    '`UPDATE entries SET updated_at = MAX(?, 0)`',
    "'UPDATE entries SET ${SET_STAMP}x' + SET_STAMP",
    `\`${UPSERT} title = excluded.title\``,
    '`INSERT OR IGNORE INTO entries (id) VALUES (?) ON CONFLICT DO UPDATE SET title = ?`',
    '`INSERT INTO ${table} (id) VALUES (?) ON CONFLICT DO UPDATE SET title = ?`',
    '`ON CONFLICT (id) DO UPDATE SET title = ?`',
    '`UPDATE ${table} SET title = ?`',
  ])('reports %s', (body) => {
    expect(names(body)).toEqual([NAME]);
  });

  it.each([
    '`UPDATE entries SET title = ?, ${SET_STAMP}`',
    '`UPDATE entries SET ${SET_STAMP}`',
    `\`${UPSERT} title = excluded.title, \${upsertStamp('entries')}\``,
    '`UPDATE ${table} SET ${SET_STAMP}`',
    '`UPDATE device_preferences SET value = ?`',
    '`INSERT INTO device_preferences (key) VALUES (?) ON CONFLICT DO UPDATE SET value = ?`',
    "`UPDATE entries SET title = ?${more ? `, note = ?` : ''}, ${SET_STAMP}`",
    "[/* UPDATE entries SET title = ? */ 'SELECT 1'] // UPDATE entries SET title = ?",
    '`SELECT ${/* UPDATE entries SET title = ? */ columns} FROM entries`',
  ])('accepts %s', (body) => {
    expect(names(body)).toEqual([]);
  });

  it('reports a statement of nested templates once', () => {
    expect(names("`UPDATE entries SET title = ?${more ? `, note = ?` : ''}`")).toEqual([NAME]);
    expect(names('`${`UPDATE entries SET title = ?`}`')).toEqual([NAME]);
  });

  it.each([
    '`UPDATE entries SET title = ?; UPDATE books SET ${SET_STAMP}`',
    '`UPDATE entries SET ${SET_STAMP}; UPDATE books SET name = ?`',
    '`UPDATE entries SET title = ? UPDATE books SET ${SET_STAMP}`',
  ])('judges two statements in one literal apart: %s', (body) => {
    expect(names(body)).toEqual([NAME]);
  });

  it('gives the line of the statement, and names the declaration', () => {
    const text =
      'function other() {}\n\nexport function late() {\n  return `\n    UPDATE books SET name = ?`;\n}';
    expect(unstamped({ [PATH]: text })).toEqual([
      { name: 'late (src/db/repositories/made-up.ts)', line: 5 },
    ]);
  });

  it('excuses one statement for each exception, and reports an exception that finds none', () => {
    const twice = scan('[`UPDATE entries SET title = ?`, `UPDATE books SET name = ?`]');
    expect(judge(twice, [[NAME, 'a reason']])).toEqual({
      unlisted: [`${NAME}, line 1`],
      stale: [],
    });
    expect(judge([], [[NAME, 'a reason']]).stale).toEqual([`${NAME}: a reason`]);
  });
});
