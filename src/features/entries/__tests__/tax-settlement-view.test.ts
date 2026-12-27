import { entryTagLabel } from '@/components/domain/loan-tag';
import { testAccount, testEntry } from '@/db/testing';
import type { AccountId, Entry } from '@/domain';
import { describe, expect, it } from 'vitest';

import { editorView } from '../model/entry-editor-mode';

const ACCOUNT = testAccount({ id: 'biz' as AccountId, name: 'Business' });
const settlement = (over: Partial<Entry> = {}) =>
  testEntry({
    kind: 'tax-settlement',
    direction: 'outflow',
    accountId: ACCOUNT.id,
    categoryId: null,
    ...over,
  });

describe('a tax payment or refund in lists and in the editor (#706)', () => {
  it.each([
    ['outflow', 'Tax payment'],
    ['inflow', 'Tax refund'],
  ] as const)('money %s is tagged "%s"', (direction, words) => {
    expect(entryTagLabel(settlement({ direction }))).toBe(words);
  });

  it('opens Account, amount, date, time, title and note, with Delete only', () => {
    const view = editorView(settlement(), [ACCOUNT], undefined);
    expect([...view.editable].sort()).toEqual([
      'account',
      'amount',
      'note',
      'occurredOn',
      'timeOfDay',
      'title',
    ]);
    expect(view.actions).toEqual({
      duplicate: false,
      copy: false,
      modeControl: false,
      delete: true,
    });
    expect(view.modeText).toBe('Tax payment');
  });

  it('is read-only on a Closed Account, with no Copy', () => {
    const view = editorView(settlement(), [{ ...ACCOUNT, isClosed: true }], undefined);
    expect(view.readOnly).toBe(true);
    expect(view.actions).toMatchObject({ copy: false, delete: false });
    expect(view.banner).toContain('Closed Account');
  });
});
