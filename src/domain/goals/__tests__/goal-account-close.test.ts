import { describe, expect, it } from 'vitest';

import { type AccountId, type Entry, goalEntriesAfterClose } from '../..';
import { standardEntry } from './goal-fixtures';

const A = 'a' as AccountId;
const B = 'b' as AccountId;
const row = (id: string, over: Partial<Entry>): Entry =>
  standardEntry({ id: id as Entry['id'], status: 'scheduled', accountId: A, ...over });
const ids = (rows: Entry[] | null) => rows?.map((e) => e.id);

describe('goalEntriesAfterClose', () => {
  it('drops the waiting Entries on the Account and keeps the rest', () => {
    const rows = [
      row('mine', {}),
      row('paid', { status: 'posted' }),
      row('other', { accountId: B }),
    ];
    expect(ids(goalEntriesAfterClose(rows, A))).toEqual(['paid', 'other']);
  });

  it('drops the other half of a Transfer with the one on the Account', () => {
    const rows = [
      row('out', { transferGroup: 'tg' }),
      row('into', { accountId: B, transferGroup: 'tg' }),
      row('keep', { accountId: B }),
    ];
    expect(ids(goalEntriesAfterClose(rows, A))).toEqual(['keep']);
  });

  it('is null when nothing leaves', () => {
    const rows = [row('paid', { status: 'posted' }), row('other', { accountId: B })];
    expect(goalEntriesAfterClose(rows, A)).toBeNull();
  });
});
