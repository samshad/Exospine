import { describe, expect, it } from 'vitest';
import { type AccountId, type Entry, type EntryId, planAccountMerge } from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { makeAccount } from './fixtures';

const source = makeAccount({ id: 'src' as AccountId, name: 'Chequing' });
const target = makeAccount({ id: 'dst' as AccountId, name: 'Savings' });
const third = makeAccount({ id: 'other' as AccountId, name: 'Wallet' });

function entry(id: string, accountId: AccountId, over: Partial<Entry> = {}): Entry {
  return standardEntry({ id: id as EntryId, accountId, ...over });
}

function transfer(
  group: string,
  fromId: AccountId,
  toId: AccountId,
  outId: string,
  inId: string,
): readonly [Entry, Entry] {
  return [
    entry(outId, fromId, {
      kind: 'transfer',
      direction: 'outflow',
      categoryId: null,
      transferGroup: group,
    }),
    entry(inId, toId, {
      kind: 'transfer',
      direction: 'inflow',
      categoryId: null,
      transferGroup: group,
    }),
  ];
}

describe('planAccountMerge', () => {
  it('returns empty lists when there are no entries', () => {
    expect(planAccountMerge(source, target, [])).toEqual({
      deleteTransferHalves: [],
      transferCount: 0,
    });
  });

  it('deletes nothing when no Transfer joins source and target', () => {
    const s1 = entry('s1', source.id);
    const bc = entry('bc', source.id, { kind: 'balance-correction', categoryId: null });
    const t1 = entry('t1', target.id);
    const o1 = entry('o1', third.id);

    const plan = planAccountMerge(source, target, [s1, t1, bc, o1]);

    expect(plan.deleteTransferHalves).toEqual([]);
    expect(plan.transferCount).toBe(0);
  });

  it('deletes both halves of transfers between source and target in either direction', () => {
    const [out1, in1] = transfer('g1', source.id, target.id, 'g1-out', 'g1-in');
    const [out2, in2] = transfer('g2', target.id, source.id, 'g2-out', 'g2-in');

    const plan = planAccountMerge(source, target, [out1, in1, out2, in2]);

    expect(plan.deleteTransferHalves).toEqual([out1, in1, out2, in2]);
    expect(plan.transferCount).toBe(2);
  });

  it('keeps Transfers with a third account', () => {
    const [out1, in1] = transfer('g3', source.id, third.id, 'g3-out', 'g3-in');
    const [out2, in2] = transfer('g4', third.id, source.id, 'g4-out', 'g4-in');

    const plan = planAccountMerge(source, target, [out1, in1, out2, in2]);

    expect(plan.deleteTransferHalves).toEqual([]);
    expect(plan.transferCount).toBe(0);
  });

  it('handles a mixed ledger including target-to-third transfers', () => {
    const s1 = entry('s1', source.id);
    const [stOut, stIn] = transfer('g-st', source.id, target.id, 'st-out', 'st-in');
    const [soOut, soIn] = transfer('g-so', source.id, third.id, 'so-out', 'so-in');
    const [toOut, toIn] = transfer('g-to', target.id, third.id, 'to-out', 'to-in');

    const plan = planAccountMerge(source, target, [s1, stOut, stIn, soOut, soIn, toOut, toIn]);

    expect(plan.deleteTransferHalves).toEqual([stOut, stIn]);
    expect(plan.transferCount).toBe(1);
  });
});
