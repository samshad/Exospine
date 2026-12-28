import { testAccount } from '@/db/testing';
import { type AccountId, type CloseChoice, type ClosePlanItem, type EntryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { standardEntry } from '../../../../domain/__tests__/standard-entry-fixtures';
import { chosenFor } from '../close-account';

const savings = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
const wallet = testAccount({ id: 'wallet' as AccountId, name: 'Wallet' });
const move = (accountId: AccountId): CloseChoice => ({ kind: 'move', accountId });

const item: ClosePlanItem = {
  rows: [standardEntry({ id: 'e1' as EntryId }), standardEntry({ id: 'e2' as EntryId })],
  targets: [savings, wallet],
  choice: move(savings.id),
};
const picks = (id: string, choice: CloseChoice) => new Map([[id, choice]]);

describe('chosenFor', () => {
  it('uses a pick to move to another target Account, keyed by any row of the item', () => {
    for (const id of ['e1', 'e2']) {
      expect(chosenFor(item, picks(id, move(wallet.id)))).toEqual({
        ...item,
        choice: { kind: 'move', accountId: 'wallet' },
      });
    }
  });

  it('uses a pick to stop', () => {
    expect(chosenFor(item, picks('e2', { kind: 'stop' }))).toEqual({
      ...item,
      choice: { kind: 'stop' },
    });
  });

  it('keeps the default with no pick for its rows', () => {
    const kept = { ...item, choice: { kind: 'move', accountId: 'savings' } };
    expect(chosenFor(item, new Map())).toEqual(kept);
    expect(chosenFor(item, picks('other', { kind: 'stop' }))).toEqual(kept);
  });

  it('keeps the default when the picked Account is no longer a target', () => {
    expect(chosenFor(item, picks('e1', move('closed-meanwhile' as AccountId)))).toEqual({
      ...item,
      choice: { kind: 'move', accountId: 'savings' },
    });
  });
});
