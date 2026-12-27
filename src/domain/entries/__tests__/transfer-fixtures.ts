import {
  type Account,
  type Book,
  type BookId,
  minorUnits,
  parseAccountId,
  parseEntryId,
  type TransferInput,
  utcMillis,
} from '../..';
import { account, day, USD } from '../../__tests__/standard-entry-fixtures';

export const must = <T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error('fixture');
  return r.value;
};
export const acc = (id: string, over: Partial<Account> = {}) =>
  account({ id: must(parseAccountId(id)), name: id, ...over });
export const biz = (id: string, over: Partial<Book> = {}): Book => ({
  id: id as BookId,
  name: id,
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
  ...over,
});
export const from = acc('chequing');
export const to = acc('savings');

export function input(over: Partial<TransferInput> = {}): TransferInput {
  return {
    id: must(parseEntryId('out-1')),
    pairId: must(parseEntryId('in-1')),
    group: 'group-1',
    from,
    to,
    amount: { amount: must(minorUnits(5000)), currency: USD },
    occurredOn: day('2026-12-12'),
    timeOfDay: 3600,
    title: 'Rent pot',
    note: 'Monthly',
    books: [],
    viewedBook: undefined,
    now: utcMillis(7_000),
    ...over,
  };
}
