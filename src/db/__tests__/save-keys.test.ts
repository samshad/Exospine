import type { AccountId, BookId, CategoryId, EntryId, SavedTitleId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { saveKeys } from '../save/save-keys';

describe('save keys', () => {
  it('names each kind of change once', () => {
    expect(saveKeys.preference('theme')).toBe('preference:theme');
    expect(saveKeys.mainCurrency).toBe('setting:mainCurrency');
    expect(saveKeys.entry('e1' as EntryId)).toBe('entry:e1');
    expect(saveKeys.savedTitle('t1' as SavedTitleId)).toBe('saved-title:t1');
    expect(saveKeys.autoAddTitles).toBe('setting:autoAddTitles');
    expect(saveKeys.book('b1' as BookId)).toBe('book:b1');
    expect(saveKeys.bookAction('x')).toBe('book-action:x');
    expect(saveKeys.recentlyDeletedGroup('g1')).toBe('recently-deleted-group:g1');
    expect(saveKeys.recentlyDeleted('i1')).toBe('recently-deleted:i1');
  });

  it('gives each Account action its own key', () => {
    const id = 'a1' as AccountId;
    expect(saveKeys.accountUpdate(id)).toBe('account-update:a1');
    expect(saveKeys.accountAction('x1')).toBe('account-action:x1');
    expect(saveKeys.accountAction('x2')).not.toBe(saveKeys.accountAction('x1'));
    expect(saveKeys.account(id)).toBe('account:a1');
    expect(new Set([saveKeys.account(id), saveKeys.accountUpdate(id)]).size).toBe(2);
    expect(saveKeys.confirmMainCurrency).not.toBe(saveKeys.mainCurrency);
  });

  it('keys each delete by its row', () => {
    expect(saveKeys.categoryDelete('c1' as CategoryId)).toBe('category-delete:c1');
    expect(saveKeys.bookDelete('b1' as BookId)).toBe('book-delete:b1');
    expect(saveKeys.savedTitleDelete('t1' as SavedTitleId)).toBe('saved-title-delete:t1');
  });

  it('keys Formatting changes by the fields they write, in any order', () => {
    expect(saveKeys.formatting(['symbolFirst', 'decimalSeparator'])).toBe(
      saveKeys.formatting(['decimalSeparator', 'symbolFirst']),
    );
    expect(saveKeys.formatting(['symbolFirst'])).not.toBe(saveKeys.formatting(['shortNumbers']));
  });
});
