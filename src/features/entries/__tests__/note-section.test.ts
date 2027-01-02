import { currencyRegistry } from '@/components/domain';
import { testEntry } from '@/db/testing';
import {
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  HOME_BOOK_ID,
  NOTE_MAX,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { initialNewForm } from '../model/entry-form';
import { noteSection } from '../model/sections/note';
import { noteOfSlices, noteToSlice } from '../model/sections/section-carry';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const cad = currencyRegistry.find('CAD' as CurrencyCode);
if (!cad.ok) throw new Error('CAD');
const ctx: SectionContext = {
  currency: cad.value,
  mainCurrency: null,
  currencyChoices: [],
  currencyByCode: () => cad.value,
  accounts: [],
  marks: { decimal: '.', thousands: ',' },
  settings: DEFAULT_FORMATTING_SETTINGS,
  today: '2026-12-12' as CivilDate,
};
const core: SectionCore = {
  form: 'entry',
  core: initialNewForm({
    today: '2026-12-12' as CivilDate,
    defaultAccountId: null,
    bookId: HOME_BOOK_ID,
  }),
};

describe('Note section', () => {
  it('starts from the stored note, or empty', () => {
    expect(
      noteSection.start(testEntry({ note: 'kept' }), {
        currencyByCode: () => undefined,
        today: '2026-12-12' as CivilDate,
        isCopy: false,
      }),
    ).toBe('kept');
    expect(
      noteSection.start(null, {
        currencyByCode: () => undefined,
        today: '2026-12-12' as CivilDate,
        isCopy: false,
      }),
    ).toBe('');
  });

  it('saves the trimmed note', () => {
    expect(noteSection.patch(' fixed ', core, null, ctx)).toEqual({ note: 'fixed' });
  });

  it('refuses a note over the limit', () => {
    expect(noteSection.validate('x'.repeat(5001), core, ctx)).toEqual({
      note: 'Keep the note under 5000 characters',
    });
    expect(noteSection.validate('x'.repeat(NOTE_MAX), core, ctx)).toEqual({});
  });

  it('is cleared by Save & add another and counts as an edit', () => {
    expect(noteSection.next?.('n')).toBe('');
    expect(noteSection.dirty('n', '')).toBe(true);
    expect(noteSection.dirty('n', 'n')).toBe(false);
  });

  it('summarises the trimmed note, or nothing when blank', () => {
    expect(noteSection.summary?.('  Lunch  ', ctx)).toBe('Lunch');
    expect(noteSection.summary?.('   ', ctx)).toBeNull();
  });

  it('moves a Transfer note into the Note slice and reads it back', () => {
    const carry = noteToSlice({ core: { note: 'hi', title: 't' }, slices: {} });
    expect(carry).toEqual({ core: { title: 't' }, slices: { note: 'hi' } });
    expect(noteOfSlices(carry.slices)).toBe('hi');
    expect(noteOfSlices({})).toBe('');
  });
});
