import { describe, expect, it } from 'vitest';

import { duplicateTransfer, type Entry, parseEntryId, utcMillis } from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { acc, from, must, to } from './transfer-fixtures';

const half = (id: string, accountId: typeof from.id, direction: 'outflow' | 'inflow'): Entry =>
  standardEntry({
    id: must(parseEntryId(id)),
    accountId,
    kind: 'transfer',
    direction,
    title: 'Rent pot',
    note: 'Monthly',
    occurredOn: day('2026-11-01'),
    timeOfDay: 3600,
    transferGroup: 'g',
  });
const pair = [half('o', from.id, 'outflow'), half('i', to.id, 'inflow')] as const;
const today = day('2026-12-12');
const ctx = { today, newId: must(parseEntryId('copy1')), now: utcMillis(9_000) };

describe('duplicateTransfer', () => {
  it('prefills both Accounts, amount, title and note, dated today with no time', () => {
    const draft = must(duplicateTransfer(pair, [from, to], ctx));
    expect(draft).toEqual({
      fromId: from.id,
      toId: to.id,
      amount: { amount: pair[0].amount, currency: pair[0].currency },
      title: 'Rent pot',
      note: 'Monthly',
      occurredOn: today,
      timeOfDay: null,
      copy: draft.copy,
    });
    expect(draft.copy).toMatchObject({
      id: 'copy1',
      accountId: from.id,
      kind: 'transfer',
      occurredOn: today,
      transferGroup: null,
    });
  });

  it('keeps a waiting Transfer schedule on the copy and dates the draft like Duplicate (Q6)', () => {
    const schedule = {
      status: 'scheduled' as const,
      dueOn: day('2026-12-20'),
      scheduleKind: 'subscription' as const,
      repeatEvery: 1,
      repeatUnit: 'monthly' as const,
    };
    const waiting: readonly [Entry, Entry] = [
      { ...pair[0], ...schedule },
      { ...pair[1], ...schedule },
    ];
    const draft = must(duplicateTransfer(waiting, [from, to], ctx));
    expect(draft.occurredOn).toBe(day('2026-12-20'));
    expect(draft.copy).toMatchObject({
      status: 'posted',
      scheduleKind: 'subscription',
      repeatEvery: 1,
      repeatUnit: 'monthly',
      dueOn: null,
      occurredOn: day('2026-12-20'),
    });
  });

  it('refuses a Transfer with a half on a Closed Account', () => {
    const closed = acc('savings', { isClosed: true });
    expect(duplicateTransfer(pair, [from, closed], ctx)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
  });

  it('refuses a pair that is not two Transfer halves', () => {
    const plain = { ...pair[1], kind: 'standard' } as Entry;
    expect(duplicateTransfer([pair[0], plain], [from, to], ctx).ok).toBe(false);
  });

  it('still refuses a Transfer whose Account is missing', () => {
    expect(duplicateTransfer(pair, [from], ctx)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
  });
});
