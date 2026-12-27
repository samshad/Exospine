import { describe, expect, it } from 'vitest';

import {
  editableFields,
  editorActions,
  editorModeFor,
  ENTRY_KINDS,
  mayHaveSchedule,
  originalDateFields,
} from '../..';
import { account, standardEntry } from '../../__tests__/standard-entry-fixtures';

const ACCOUNT_ID = account().id;

describe('editorModeFor', () => {
  it('is Standard for a new Entry and a plain Entry', () => {
    expect(editorModeFor(null, [account()])).toBe('standard');
    expect(editorModeFor(standardEntry(), [account({ id: ACCOUNT_ID })])).toBe('standard');
  });

  it('follows the Entry kind', () => {
    const accounts = [account({ id: ACCOUNT_ID })];
    expect(editorModeFor(standardEntry({ kind: 'transfer' }), accounts)).toBe('transfer');
    expect(editorModeFor(standardEntry({ kind: 'balance-correction' }), accounts)).toBe(
      'balance-correction',
    );
  });

  it('is closed when the Entry sits on a Closed Account, whatever its kind', () => {
    const accounts = [account({ id: ACCOUNT_ID, isClosed: true })];
    expect(editorModeFor(standardEntry(), accounts)).toBe('closed');
    expect(editorModeFor(standardEntry({ kind: 'balance-correction' }), accounts)).toBe('closed');
    expect(editorModeFor(standardEntry({ kind: 'transfer' }), accounts)).toBe('closed');
  });
});

describe('editableFields (every row of the plan table)', () => {
  it('opens a tax payment without Category and Tax, and none of a waiting one (#706)', () => {
    expect([...editableFields('tax-settlement', 'none')].sort()).toEqual([
      'account',
      'amount',
      'note',
      'occurredOn',
      'timeOfDay',
      'title',
    ]);
    expect(editableFields('tax-settlement', 'none', true).size).toBe(0);
  });

  const STANDARD = [
    'account',
    'amount',
    'book',
    'category',
    'equivalent',
    'mode',
    'note',
    'occurredOn',
    'refund',
    'subcategory',
    'tax',
    'timeOfDay',
    'title',
  ];
  const TRANSFER = [
    'account',
    'amount',
    'book',
    'note',
    'occurredOn',
    'timeOfDay',
    'title',
    'toAccount',
  ];

  it('standard: every field except toAccount', () => {
    expect([...editableFields('standard', 'none')].sort()).toEqual(STANDARD);
  });

  it('transfer, open: its eight fields and no Category, Subcategory, Refund or Equivalent', () => {
    expect([...editableFields('transfer', 'none')].sort()).toEqual(TRANSFER);
  });

  it('transfer, closed-half or missing-half: nothing', () => {
    expect(editableFields('transfer', 'closed-half').size).toBe(0);
    expect(editableFields('transfer', 'missing-half').size).toBe(0);
  });

  it('balance-correction: only date and note', () => {
    expect([...editableFields('balance-correction', 'none')].sort()).toEqual([
      'note',
      'occurredOn',
    ]);
  });

  it('balance-correction that waits: only the note, and no original date', () => {
    expect([...editableFields('balance-correction', 'none', true)]).toEqual(['note']);
    expect(originalDateFields('balance-correction', 'none', true).size).toBe(0);
    expect([...editableFields('standard', 'none', true)].sort()).toEqual(STANDARD);
  });

  const UNSCHEDULED: readonly string[] = [
    'balance-correction',
    'loan-principal',
    'loan-forgiveness',
    'tax-settlement',
  ];

  it.each(ENTRY_KINDS)('mayHaveSchedule(%s): not a correction or a loan record', (kind) => {
    expect(mayHaveSchedule(kind)).toBe(!UNSCHEDULED.includes(kind));
  });

  it('closed: nothing', () => {
    expect(editableFields('closed', 'none').size).toBe(0);
  });
});

describe('editorActions (every row of the plan table)', () => {
  const actions = (duplicate: boolean, copy: boolean, modeControl: boolean, del = false) => ({
    duplicate,
    copy,
    modeControl,
    delete: del,
  });

  it('standard, new: no Duplicate, Copy or Delete, with the mode control', () => {
    expect(editorActions('standard', 'none', true)).toEqual(actions(false, false, true));
  });

  it('standard, saved: Duplicate, Delete and the mode control', () => {
    expect(editorActions('standard', 'none', false)).toEqual(actions(true, false, true, true));
  });

  it('closed: Copy only, and no mode control or Delete', () => {
    expect(editorActions('closed', 'none', false)).toEqual(actions(false, true, false));
  });

  it('balance-correction: Delete only', () => {
    expect(editorActions('balance-correction', 'none', false)).toEqual(
      actions(false, false, false, true),
    );
  });

  it('transfer, new: the mode control only', () => {
    expect(editorActions('transfer', 'none', true)).toEqual(actions(false, false, true));
  });

  it('transfer, saved and open: Duplicate and Delete, no mode control', () => {
    expect(editorActions('transfer', 'none', false)).toEqual(actions(true, false, false, true));
  });

  it('transfer, a half on a Closed Account: nothing, not even Delete', () => {
    expect(editorActions('transfer', 'closed-half', false)).toEqual(actions(false, false, false));
  });

  it('transfer, a half missing: Delete only (D7)', () => {
    expect(editorActions('transfer', 'missing-half', false)).toEqual(
      actions(false, false, false, true),
    );
  });
});

describe('originalDateFields', () => {
  it('offers the date and time back on a Standard Entry', () => {
    expect([...originalDateFields('standard', 'none')].sort()).toEqual(['occurredOn', 'timeOfDay']);
  });

  it('offers only the date back on a Balance Correction', () => {
    expect([...originalDateFields('balance-correction', 'none')]).toEqual(['occurredOn']);
  });

  it('offers nothing on a Closed Account Entry or a locked Transfer', () => {
    expect(originalDateFields('closed', 'none').size).toBe(0);
    expect(originalDateFields('transfer', 'closed-half').size).toBe(0);
    expect(originalDateFields('transfer', 'missing-half').size).toBe(0);
  });
});
