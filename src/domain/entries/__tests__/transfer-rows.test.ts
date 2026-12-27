import { describe, expect, it } from 'vitest';

import {
  listRowKey,
  matchKeys,
  newTransfer,
  pairTransferRows,
  parseEntryId,
  selectionKeyOf,
} from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { input, must } from './transfer-fixtures';

const [out, into] = must(newTransfer(input()));
const plain = standardEntry();

describe('pairTransferRows', () => {
  it('collapses both halves into one From to To row, From first, whatever the order', () => {
    expect(pairTransferRows([into, out])).toEqual([{ type: 'transfer', from: out, to: into }]);
    expect(pairTransferRows([out, into])).toEqual([{ type: 'transfer', from: out, to: into }]);
  });

  it('shows a lone half as its own signed row', () => {
    expect(pairTransferRows([into])).toEqual([{ type: 'entry', entry: into }]);
  });

  it('keeps other rows in order and places the pair at its first half', () => {
    const rows = pairTransferRows([
      plain,
      into,
      standardEntry({ id: must(parseEntryId('e2')) }),
      out,
    ]);
    expect(rows.map((r) => r.type)).toEqual(['entry', 'transfer', 'entry']);
  });

  it('keeps two same-direction halves of one group as plain rows, each in place', () => {
    const twin = { ...out, id: must(parseEntryId('out-2')) };
    expect(pairTransferRows([out, plain, twin])).toEqual([
      { type: 'entry', entry: out },
      { type: 'entry', entry: plain },
      { type: 'entry', entry: twin },
    ]);
  });

  it('never pairs a non-Transfer row that carries a transferGroup', () => {
    const tagged = standardEntry({ transferGroup: out.transferGroup });
    expect(pairTransferRows([tagged, into])).toEqual([
      { type: 'entry', entry: tagged },
      { type: 'entry', entry: into },
    ]);
  });
});

describe('listRowKey and matchKeys', () => {
  it('keys a paired row by its group and a plain row by its id', () => {
    const pair = pairTransferRows([out, into])[0];
    if (pair === undefined) throw new Error('fixture');
    expect(listRowKey(pair)).toBe('transfer:group-1');
    expect(listRowKey({ type: 'entry', entry: plain })).toBe(plain.id);
  });

  it('keys a lone Transfer half by its group too, so it keeps its key when the partner loads', () => {
    expect(selectionKeyOf(into)).toBe('transfer:group-1');
    expect(selectionKeyOf(out)).toBe('transfer:group-1');
    expect(listRowKey({ type: 'entry', entry: into })).toBe('transfer:group-1');
    expect(selectionKeyOf(plain)).toBe(plain.id);
  });

  it('gives one key for both halves or a lone half, and the id for a plain Entry', () => {
    const matches = (list: (typeof out)[]) =>
      matchKeys(list.map((e) => ({ id: e.id, transferGroup: e.transferGroup })));
    expect(matches([out, plain, into])).toEqual(['transfer:group-1', plain.id]);
    expect(matches([out])).toEqual(['transfer:group-1']);
    expect(matches([into])).toEqual(['transfer:group-1']);
  });

  it('matches the keys of the paired rows', () => {
    const rows = pairTransferRows([out, plain, into]).map(listRowKey);
    const keys = matchKeys([out, plain, into]);
    expect(keys).toEqual(rows);
  });
});
