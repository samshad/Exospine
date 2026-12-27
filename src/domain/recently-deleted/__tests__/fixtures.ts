import {
  type Book,
  type BookId,
  type Category,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type Entry,
  type RecentlyDeletedItem,
  type RestoreContext,
  type SavedReport,
  type SavedReportId,
  type TransferInput,
  buildDeleteBundle,
  newTransfer,
  utcMillis,
} from '../..';
import { account, category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { from, input, to } from '../../entries/__tests__/transfer-fixtures';

export { account, category, standardEntry };
export const NOW = utcMillis(10_000);

export const chequing = from;
export const savings = to;
export const book = (id: string, over: Partial<Book> = {}): Book => ({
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

export function transferHalves(over: Partial<TransferInput> = {}): readonly [Entry, Entry] {
  const result = newTransfer(input({ from: chequing, to: savings, ...over }));
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

function firstItem(items: readonly RecentlyDeletedItem[]): RecentlyDeletedItem {
  const [item] = items;
  if (item === undefined) throw new Error('fixture');
  return item;
}

export function entryItem(over: Partial<Entry> = {}, accountId = chequing.id): RecentlyDeletedItem {
  const entry = standardEntry({ accountId, ...over });
  const bundle = buildDeleteBundle([{ type: 'entry', entry, categoryName: 'Food' }], NOW, 'g1');
  return firstItem(bundle.items);
}

export function transferItem(): RecentlyDeletedItem {
  const halves = transferHalves();
  const bundle = buildDeleteBundle(
    [{ type: 'transfer', halves, fromName: 'Chequing', toName: 'Savings' }],
    NOW,
    'g2',
  );
  return firstItem(bundle.items);
}

export const savedReport = (id: string, name: string, sortOrder = 0): SavedReport => ({
  id: id as SavedReportId,
  name,
  state: {
    version: CUSTOM_REPORT_STATE_VERSION,
    filter: EMPTY_REPORT_FILTER,
    view: DEFAULT_VIEW_SETTINGS,
  },
  sortOrder,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(5_000),
});

export function savedReportItem(report: SavedReport, groupId = 'g1'): RecentlyDeletedItem {
  const bundle = buildDeleteBundle([{ type: 'saved-report', report }], NOW, groupId);
  return firstItem(bundle.items);
}

export function ctx(over: Partial<RestoreContext> = {}): RestoreContext {
  const food: Category = category('food');
  return {
    accounts: [chequing, savings],
    categories: [food],
    books: [],
    taxRates: [],
    savedReports: [],
    taxFilings: [],
    loans: [],
    transferHalves: [],
    bin: [],
    ...over,
  };
}
