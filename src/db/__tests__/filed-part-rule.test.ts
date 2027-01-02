import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { dbSourcePath } from '@/test/db-source-path';

/**
 * Filed-part rule (ADR 0046): a write through `useReadThenWrite` or `useUndoDelete` that changes a
 * filed return and forgets its `filed` part goes through without a question, and no other test
 * fails. The hooks listed here never need to ask, each for its reason. Limit: this proves that a
 * `filed` part is there, not that its rows are right.
 */
const sources = import.meta.glob<string>('../hooks/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const WITHOUT_A_FILED_PART = Object.entries({
  'An Undo never asks': [
    'useUndoDelete',
    'useUndoRowDelete',
    'useUndoLoanRepair',
    'useUndoCloseAccount',
    'useUndoDeleteAccount',
    'useUndoDeleteBook',
    'useUndoBulkCopy',
    'useUndoBulkEdit',
    'useUndoGroup',
    'useUndoLoanAction',
    'useUndoMakeTaxPaymentWrite',
    'useUndoResolution',
    'useUndoUnmarkTaxFiling',
  ],
  'Auto-pay never asks': ['useAutoPayPlans'],
  'Changes only the link to a Budget or a Goal': ['useBulkRemove'],
  'Changes only the Account of an Entry; a merge also deletes Transfers, which no filing covers': [
    'useMergeAccounts',
  ],
  'The Entry editor asks before the delete': ['useDeleteEntry'],
  'Merges only within one Kind': ['useMergeCategory'],
  'A Kind switch or level move on a filed return is refused, by the screen and by the save itself':
    ['useSaveCategory'],
  'Of the Entries, changes only waiting ones': [
    'useCloseAccount',
    'useArchiveLoan',
    'useRestoreLoan',
    'useRemovalPress',
  ],
  'Of live Entries, clears at most the link to a Goal; removes only what is already in Recently Deleted':
    [
      'usePurgeAccountDeletedEntries',
      'useDeleteForever',
      'useEmptyRecentlyDeleted',
      'useApplyRetention',
      'usePurgeExpired',
    ],
  'Writes only a Principal or Forgiveness row of a Loan, which no filing covers, and waiting Entries':
    ['useGuardedLoanAction'],
  'Writes only a Balance Correction, which no filing covers': ['useCorrectBalance'],
  'Writes no Entry': [
    'useAcceptNewBalance',
    'useAddSuggestedCategories',
    'useBudgetSave',
    'useConvertAllLimits',
    'useCreateSavedReport',
    'useRenameSavedReport',
    'useSaveCustomCurrency',
    'useCurrencyCheckedUpdate',
    'useUpsertLimit',
  ],
  'Writes a Tax Filing and no Entry': ['useSaveTaxFiling'],
  'Writes the plan of the hook that calls it, and each of those is looked at itself': [
    'useCheckedRestore',
    'useCheckedMerge',
  ],
}).flatMap(([, hooks]) => hooks);

const WRITE_HOOKS = new Set([
  'useReadThenWrite',
  'useUndoDelete',
  'useCheckedRestore',
  'useCheckedMerge',
]);

interface Write {
  readonly hook: string;
  readonly file: string;
  readonly filed: boolean;
}

const isCallOf = (node: ts.Node, names: ReadonlySet<string>): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text);

/** A `filed` property (shorthand too), or a call of `filedRestore`, anywhere inside the node. */
function namesFiled(node: ts.Node): boolean {
  if (
    (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
    ts.isIdentifier(node.name) &&
    node.name.text === 'filed'
  ) {
    return true;
  }
  if (isCallOf(node, new Set(['filedRestore']))) return true;
  return ts.forEachChild(node, (child) => namesFiled(child) || undefined) ?? false;
}

/** The top-level functions and consts of a file, each with its name. */
function declarations(source: ts.SourceFile): (readonly [string, ts.Node])[] {
  return source.statements.flatMap((statement): (readonly [string, ts.Node])[] => {
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.map((declaration) => [
        declaration.name.getText(source),
        declaration,
      ]);
    }
    const name = ts.isFunctionDeclaration(statement) ? statement.name?.text : undefined;
    return [[name ?? '(unnamed)', statement]];
  });
}

function writesIn(path: string, text: string): Write[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const file = dbSourcePath(path);
  return declarations(source).flatMap(([hook, declaration]) => {
    const found: Write[] = [];
    const visit = (node: ts.Node): void => {
      if (isCallOf(node, WRITE_HOOKS)) {
        found.push({ hook, file, filed: node.arguments.some(namesFiled) });
      }
      ts.forEachChild(node, visit);
    };
    visit(declaration);
    return found;
  });
}

const writes = Object.entries(sources).flatMap(([path, text]) => writesIn(path, text));
const unfiled = writes.filter((write) => !write.filed);
const named = ({ hook, file }: Write) => `${hook} (${file})`;

describe('filed-part rule', () => {
  it('lists every hook that writes without a `filed` part', () => {
    const unlisted = unfiled.filter(({ hook }) => !WITHOUT_A_FILED_PART.includes(hook));
    expect(
      unlisted.map(named),
      'These writes never ask about a filed return: give each a `filed` part, or list the hook with its reason if it never needs to ask',
    ).toEqual([]);
  });

  it('lists no hook that is gone or has a `filed` part now', () => {
    const stale = WITHOUT_A_FILED_PART.flatMap((name) => {
      const own = writes.filter(({ hook }) => hook === name);
      if (own.length === 0) return [`${name} (no such write in src/db/hooks/)`];
      return own.filter((write) => write.filed).map(named);
    });
    expect(stale, 'Take these names out of the list').toEqual([]);
  });

  it('finds writes with a `filed` part and writes without one', () => {
    expect(unfiled.length).toBeGreaterThan(0);
    expect(writes.length - unfiled.length).toBeGreaterThan(0);
  });
});
