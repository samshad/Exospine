import { describe, expect, it } from 'vitest';

import { type Entry, selectionBarState } from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { acc } from './transfer-fixtures';

const open = acc('open');
const shut = acc('shut', { isClosed: true });
const canCopy = (...entries: Entry[]) =>
  selectionBarState(
    entries.map((entry) => entry.id),
    entries.map((entry) => ({ entry })),
    [open, shut],
  ).canCopy;
const onShut = (over: Partial<Entry> = {}) => standardEntry({ accountId: shut.id, ...over });

describe('selectionBarState canCopy', () => {
  it('offers Copy for a paid Entry on a Closed Account, also beside a skipped one', () => {
    expect(canCopy(onShut())).toBe(true);
    expect(canCopy(onShut({ status: 'skipped' }), onShut())).toBe(true);
  });

  it('offers no Copy for a skipped or waiting Entry on a Closed Account', () => {
    expect(canCopy(onShut({ status: 'skipped' }))).toBe(false);
    expect(canCopy(onShut({ status: 'scheduled' }))).toBe(false);
  });

  it('offers no Copy for a paid Entry on an open Account', () => {
    expect(canCopy(standardEntry({ accountId: open.id }))).toBe(false);
  });
});
