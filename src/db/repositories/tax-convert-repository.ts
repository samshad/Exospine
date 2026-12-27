/** The write of "Make it a tax payment" (#706) and its Undo, planned from the rows as they are now. */
import {
  asTaxPayment,
  type Budget,
  canBecomeTaxPayment,
  type Category,
  type Entry,
  nextStamp,
  type TaxConvertBlock,
  type TaxFilingId,
  type UtcMillis,
  validateTaxSettlement,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { listAccounts } from './accounts-repository';
import { listBooks } from './books-repository';
import { listBudgets } from './budgets-repository';
import { listCategories } from './categories-repository';
import { getEntry, updateEntryEditorFieldsStatement } from './entries-repository';
import type { EntryEditFields } from './entry-columns';
import { gated } from './guarded-delete-statements';
import { type SqlFragment, wherePart } from './sql-fragment';
import { listTaxFilings } from './tax-filings-repository';

/** Every column the change writes; the Undo writes the same ones back. */
const CONVERT_FIELDS: EntryEditFields = [
  'kind',
  'taxFilingId',
  'categoryId',
  'subcategoryId',
  'manualBudgetId',
  'excludedBudgetIds',
  'scheduleKind',
  'dueOn',
  'nextOccurrenceCreated',
];

/** `changed`: the row is not as it was. `link-gone`: its Category or Budget is gone or no longer fits. */
export type TaxConvertRefusal = TaxConvertBlock | 'changed' | 'filing-gone' | 'link-gone';

/** Nothing was written; `reason` says why. */
export class TaxConvertRefusedError extends Error {
  readonly reason: TaxConvertRefusal;

  constructor(reason: TaxConvertRefusal) {
    super(`Tax payment not changed: ${reason}`);
    this.name = 'TaxConvertRefusedError';
    this.reason = reason;
  }
}

/** What must still be so of the Categories and Budgets a row names, for them to fit it again. */
export interface TaxConvertLinks {
  readonly categories: readonly Pick<Category, 'id' | 'parentId' | 'kind'>[];
  readonly budgets: readonly Pick<Budget, 'id' | 'kind' | 'side' | 'bookId' | 'currency'>[];
}

/** What the Undo needs: the whole old row, the written one, and the links the old row had then. */
export interface MadeTaxPayment {
  readonly filingId: TaxFilingId;
  readonly before: Entry;
  readonly after: Entry;
  readonly links: TaxConvertLinks;
}

const stampIs = (stamp: UtcMillis): SqlFragment => ({ sql: '? = updated_at', params: [stamp] });

/** Every link is there and fits as it did; a new name or limit does not matter. */
const linksStand = ({ categories, budgets }: TaxConvertLinks): SqlFragment =>
  wherePart(
    { sql: '1', params: [] },
    ...categories.map(({ id, parentId, kind }) => ({
      sql: 'EXISTS (SELECT 1 FROM categories WHERE id = ? AND parent_id IS ? AND kind = ?)',
      params: [id, parentId, kind],
    })),
    ...budgets.map(({ id, kind, side, bookId, currency }) => ({
      sql: `EXISTS (SELECT 1 FROM budgets
        WHERE id = ? AND kind = ? AND side = ? AND book_id = ? AND currency = ?)`,
      params: [id, kind, side, bookId, currency],
    })),
  );

/** The stored Categories and Budgets among those the row names. */
async function storedLinks(client: ReadClient, row: Entry): Promise<TaxConvertLinks> {
  const [categories, budgets] = await Promise.all([listCategories(client), listBudgets(client)]);
  const named = [row.manualBudgetId, ...row.excludedBudgetIds];
  return {
    categories: categories.filter(({ id }) => id === row.categoryId || id === row.subcategoryId),
    budgets: budgets.filter(({ id }) => named.includes(id)),
  };
}

export async function planMakeTaxPayment(
  client: ReadClient,
  shown: Pick<Entry, 'id' | 'updatedAt'>,
  filingId: TaxFilingId,
  now: UtcMillis,
): Promise<{ made: MadeTaxPayment; statement: Statement }> {
  const [before, accounts, books, categories, filings] = await Promise.all([
    getEntry(client, shown.id),
    listAccounts(client),
    listBooks(client),
    listCategories(client),
    listTaxFilings(client),
  ]);
  if (before === null) throw new TaxConvertRefusedError('changed');
  const block = canBecomeTaxPayment(before, { accounts, categories });
  if (before.updatedAt !== shown.updatedAt) throw new TaxConvertRefusedError('changed');
  if (block !== null) throw new TaxConvertRefusedError(block);
  if (!filings.some((filing) => filing.id === filingId)) {
    throw new TaxConvertRefusedError('filing-gone');
  }
  const after = asTaxPayment(before, filingId, nextStamp(now, before.updatedAt));
  const checked = validateTaxSettlement(after, { accounts, books, stored: before });
  if (!checked.ok) throw new TaxConvertRefusedError('changed');
  return {
    made: { filingId, before, after, links: await storedLinks(client, before) },
    statement: gated(
      updateEntryEditorFieldsStatement(after, CONVERT_FIELDS),
      stampIs(before.updatedAt),
    ),
  };
}

/** Puts the old row back, whole or not at all; only its stamp moves on. */
export async function planUndoMakeTaxPayment(
  client: ReadClient,
  { before, after, links }: MadeTaxPayment,
  now: UtcMillis,
): Promise<{ restored: Entry; statement: Statement }> {
  const stored = await getEntry(client, after.id);
  if (stored?.updatedAt !== after.updatedAt) throw new TaxConvertRefusedError('changed');
  const fit = linksStand(links);
  if ((await client.query(`SELECT 1 AS fits WHERE ${fit.sql}`, fit.params)).length === 0) {
    throw new TaxConvertRefusedError('link-gone');
  }
  const restored = { ...before, updatedAt: nextStamp(now, stored.updatedAt) };
  return {
    restored,
    statement: gated(
      updateEntryEditorFieldsStatement(restored, CONVERT_FIELDS),
      wherePart(stampIs(after.updatedAt), fit),
    ),
  };
}
