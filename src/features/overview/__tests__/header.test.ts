import type { Book, BookScope, CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { headerDateText, overviewCards, scopeLine } from '../model/header';

const book = (id: string, kind: 'home' | 'business', name: string, archived = false): Book =>
  ({
    id,
    name,
    kind,
    isArchived: archived,
    sortOrder: 0,
    createdAt: 0,
    updatedAt: 0,
  }) as unknown as Book;

const HOME = book('home', 'home', 'Home');
const ACME = book('biz', 'business', 'Acme');
const ALL: BookScope = { kind: 'all' };

describe('overview header model', () => {
  it('writes the long date in capitals with the plain zone name', () => {
    expect(headerDateText('2026-12-13' as CivilDate, 'Atlantic Time')).toBe(
      'SUNDAY, DECEMBER 13, 2026 · Atlantic Time',
    );
    expect(headerDateText('2026-12-13' as CivilDate, null)).toBe('SUNDAY, DECEMBER 13, 2026');
  });

  it('shows the scope line only while a Business Book is active', () => {
    expect(scopeLine(ALL, [HOME])).toBeNull();
    expect(scopeLine(ALL, [HOME, book('biz', 'business', 'Acme', true)])).toBeNull();
    expect(scopeLine(ALL, [HOME, ACME])).toBe('Scope: All Books');
    expect(scopeLine({ kind: 'one', bookId: 'home' } as BookScope, [HOME, ACME])).toBe(
      'Scope: Home',
    );
  });

  it('picks the cards from whether the Ledger has any Entry', () => {
    expect(overviewCards(undefined)).toBe('loading');
    expect(overviewCards(false)).toBe('welcome');
    expect(overviewCards(true)).toBe('activity');
  });
});
