import { testEntry } from '@/db/testing';
import {
  type Account,
  type AccountId,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type UtcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildCorrectionFromForm } from '../model/entry-correction';
import { editorView, WAITING_LOAN_ROW_BANNER } from '../model/entry-editor-mode';
import { type EntryForm, formFromEntry } from '../model/entry-form';
import { currencyRegistry } from '@/components/domain';
import { noteSection } from '../model/sections/note';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const account = (isClosed: boolean): Account => ({
  id: 'acc-1' as AccountId,
  name: 'Old Visa',
  type: 'cash',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed,
});
const correction = testEntry({
  accountId: 'acc-1' as AccountId,
  kind: 'balance-correction',
  categoryId: null,
  title: 'Balance correction',
});

const FREE = ['amount', 'title', 'occurredOn', 'timeOfDay', 'equivalent', 'tax', 'note'];

describe('the fields and banner of a loan row (#700)', () => {
  it.each([
    ['loan-forgiveness', 'posted', FREE, false],
    ['loan-payment', 'posted', [...FREE, 'account'], false],
    ['loan-payment', 'scheduled', ['occurredOn'], false],
    ['loan-principal', 'posted', [], false],
    ['loan-principal', 'scheduled', [], true],
    ['loan-forgiveness', 'scheduled', [], true],
  ] as const)('%s, %s: %j', (kind, status, fields, never) => {
    const row = testEntry({ accountId: 'acc-1' as AccountId, kind, status, loanId: 'loan-1' });
    const view = editorView(row, [account(false)], undefined, kind);
    expect([...view.editable].sort()).toEqual([...fields].sort());
    expect(view.banner).toBe(never ? WAITING_LOAN_ROW_BANNER : null);
    expect(view.actions.delete).toBe(true);
  });
});

describe('"Use original date" on a loan row (#700)', () => {
  it.each([
    ['loan-principal', 'posted', []],
    ['loan-forgiveness', 'scheduled', []],
    ['loan-payment', 'scheduled', ['occurredOn']],
  ] as const)('%s, %s: puts back %j', (kind, status, fields) => {
    const row = testEntry({ accountId: 'acc-1' as AccountId, kind, status, loanId: 'loan-1' });
    const view = editorView(row, [account(false)], undefined, kind);
    expect([...view.originalDate]).toEqual(fields);
  });
});

describe('editorView', () => {
  it('has no banner or mode text for a new or plain Entry', () => {
    const view = editorView(null, [account(false)], undefined);
    expect(view).toMatchObject({ mode: 'standard', banner: null, modeText: null });
    expect(view.actions.modeControl).toBe(true);
  });

  it('limits a Balance Correction to date and note, with its banner and title', () => {
    const view = editorView(correction, [account(false)], undefined);
    expect(view.mode).toBe('balance-correction');
    expect([...view.editable].sort()).toEqual(['note', 'occurredOn']);
    expect(view.banner).toBe(
      'To change the amount, delete this correction and use Correct balance again.',
    );
    expect(view.modeText).toBe('Balance correction');
    expect(view.actions).toEqual({
      delete: true,
      duplicate: false,
      copy: false,
      modeControl: false,
    });
  });

  it('makes a Closed Account Entry read-only with the Account named in the banner', () => {
    const view = editorView(
      testEntry({ accountId: 'acc-1' as AccountId }),
      [account(true)],
      undefined,
    );
    expect(view.mode).toBe('closed');
    expect(view.editable.size).toBe(0);
    expect(view.banner).toBe('Old Visa is a Closed Account. Its entries are read-only history.');
    expect(view.actions.copy).toBe(true);
    expect(view.actions.modeControl).toBe(false);
  });

  it.each([
    ['skipped', false],
    ['scheduled', false],
    ['posted', true],
  ] as const)('on a Closed Account, offers Copy for a %s Entry: %s', (status, copy) => {
    const entry = testEntry({ accountId: 'acc-1' as AccountId, status });
    const view = editorView(entry, [account(true)], undefined);
    expect(view.actions.copy).toBe(copy);
    expect(view.readOnly).toBe(true);
    expect(view.banner).toBe('Old Visa is a Closed Account. Its entries are read-only history.');
  });

  it.each([
    [
      'a waiting',
      'scheduled',
      false,
      "This balance correction is never paid. Delete it if you don't need it.",
    ],
    [
      'a paid',
      'posted',
      false,
      'To change the amount, delete this correction and use Correct balance again.',
    ],
    [
      'a waiting closed',
      'scheduled',
      true,
      'Old Visa is a Closed Account. Its entries are read-only history.',
    ],
  ] as const)('gives %s Balance Correction its banner', (_name, status, closed, banner) => {
    const view = editorView({ ...correction, status }, [account(closed)], undefined);
    expect(view.banner).toBe(banner);
  });

  it('gives a closed Balance Correction no Copy', () => {
    const view = editorView(correction, [account(true)], undefined);
    expect(view.actions.copy).toBe(false);
    expect(view.modeText).toBe('Balance correction');
  });
});

describe('editorView for a Transfer half', () => {
  const half = testEntry({ accountId: 'acc-1' as AccountId, kind: 'transfer', transferGroup: 'g' });
  const pair = testEntry({
    id: 'in' as never,
    accountId: 'acc-2' as AccountId,
    kind: 'transfer',
    transferGroup: 'g',
  });
  const second = { ...account(false), id: 'acc-2' as AccountId };

  it('is editable with the fixed Mode text and no banner when both sides are open', () => {
    const view = editorView(half, [account(false), second], pair);
    expect(view).toMatchObject({
      mode: 'transfer',
      lock: 'none',
      banner: null,
      modeText: 'Transfer',
    });
    expect(view.editable.has('toAccount')).toBe(true);
    expect(view.actions.modeControl).toBe(false);
  });

  it('locks with the closed-account text when either side is on a Closed Account', () => {
    const view = editorView(half, [account(false), { ...second, isClosed: true }], pair);
    expect(view.lock).toBe('closed-half');
    expect(view.editable.size).toBe(0);
    expect(view.banner).toBe(
      'One side of this transfer is on a Closed Account. Closed accounts are read-only history, so this transfer is locked.',
    );
  });

  it('locks with the missing-half text when the other half is gone', () => {
    const view = editorView(half, [account(false)], null);
    expect(view.lock).toBe('missing-half');
    expect(view.editable.size).toBe(0);
    expect(view.banner).toBe(
      "The other side of this transfer is missing, so it can't be edited. Delete it from the list.",
    );
  });
});

describe('buildCorrectionFromForm', () => {
  const cad = currencyRegistry.find('CAD' as CurrencyCode);
  if (!cad.ok) throw new Error('CAD');
  const stored = testEntry({ ...correction, amount: 5000 as never, bookId: 'book-x' as never });
  const form = (patch: Partial<EntryForm>): EntryForm => ({
    ...formFromEntry(stored, cad.value, []),
    ...patch,
  });
  const noteCore: SectionCore = { form: 'entry', core: form({}) };
  const noteCtx: SectionContext = {
    currency: cad.value,
    mainCurrency: null,
    currencyChoices: [],
    currencyByCode: () => cad.value,
    accounts: [],
    marks: { decimal: '.', thousands: ',' },
    settings: DEFAULT_FORMATTING_SETTINGS,
    today: '2026-12-12' as never,
  };

  it('replaces only the date and note, leaving amount, Account, Category and Book', () => {
    const built = buildCorrectionFromForm(
      form({ occurredOn: '2026-11-01' as never, amountText: '1.00', categoryId: null }),
      stored,
      9 as UtcMillis,
      noteSection.patch(' fixed ', noteCore, null, noteCtx),
      noteCtx.today,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value).toEqual({
      ...stored,
      occurredOn: '2026-11-01',
      note: 'fixed',
      updatedAt: 9,
    });
  });

  it('refuses a date after today, with the text under the date', () => {
    const built = buildCorrectionFromForm(
      form({ occurredOn: '2026-12-13' as never }),
      stored,
      9 as UtcMillis,
      {},
      noteCtx.today,
    );
    expect(built).toEqual({
      ok: false,
      error: { date: "A counted balance can't be in the future." },
    });
  });

  it('keeps the future date the row already has when only the note changes', () => {
    const ahead = { ...stored, occurredOn: '2027-01-05' as never };
    const built = buildCorrectionFromForm(
      form({ occurredOn: ahead.occurredOn }),
      ahead,
      9 as UtcMillis,
      { note: 'fixed' },
      noteCtx.today,
    );
    expect(built).toEqual({ ok: true, value: { ...ahead, note: 'fixed', updatedAt: 9 } });
  });
});
