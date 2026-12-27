import {
  parseCivilDate,
  HOME_BOOK_ID,
  minorUnits,
  newStandardEntry,
  parseAccountId,
  parseCategoryId,
  parseEntryId,
  utcMillis,
  type Account,
  type Category,
  type CivilDate,
  type Entry,
} from '..';
import { EUR, USD } from './entry-fixtures';

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('fixture');
  return r.value;
}

export { EUR, USD };
export const day = (text: string): CivilDate => must(parseCivilDate(text));

export function account(over: Partial<Account> = {}): Account {
  return {
    id: must(parseAccountId('acc1')),
    name: 'Cash',
    type: 'cash',
    last4: null,
    currency: USD,
    defaultBookId: null,
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed: false,
    ...over,
  };
}

export function category(id: string, over: Partial<Category> = {}): Category {
  return {
    id: must(parseCategoryId(id)),
    name: id,
    kind: 'expense',
    parentId: null,
    colour: null,
    icon: null,
    emoji: null,
    sortOrder: 0,
    isArchived: false,
    ...over,
  };
}

export function standardEntry(over: Partial<Entry> = {}): Entry {
  const base = newStandardEntry({
    id: must(parseEntryId('e1')),
    account: account(),
    categoryId: must(parseCategoryId('food')),
    direction: 'outflow',
    amount: must(minorUnits(1250)),
    occurredOn: day('2026-12-12'),
    title: 'Lunch',
    note: '',
    bookId: HOME_BOOK_ID,
    now: utcMillis(1_000),
  });
  return { ...base, ...over };
}
