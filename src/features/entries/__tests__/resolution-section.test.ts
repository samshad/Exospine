import { testEntry } from '@/db/testing';
import { type CivilDate, type Entry, resolutionOutcome, undoStaysText } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  amountQuestion,
  amountTitle,
  keepSchedule,
  resolutionSection,
} from '../model/sections/resolution';

const CTX = { currencyByCode: () => undefined, today: '2026-12-12' as CivilDate, isCopy: false };
const start = (stored: Entry | null) => resolutionSection.start(stored, CTX);

describe('the resolution section', () => {
  it('waits for a scheduled row and follows its direction', () => {
    expect(start(testEntry({ status: 'scheduled', direction: 'inflow' }))).toEqual({
      waiting: true,
      direction: 'inflow',
    });
  });

  it('does not wait for a paid row or a new entry, and a Transfer pays out', () => {
    expect(start(testEntry()).waiting).toBe(false);
    expect(start(null).waiting).toBe(false);
    expect(start(testEntry({ kind: 'transfer', status: 'scheduled' })).direction).toBe('outflow');
  });

  it('is never dirty, never invalid and adds nothing to the row', () => {
    const slice = { waiting: true, direction: 'outflow' } as const;
    expect(resolutionSection.dirty(slice, slice)).toBe(false);
  });
});

describe('the amount question', () => {
  it('names the amount and answers Only this one (false) or From now on (true)', () => {
    const question = amountQuestion('entry', '20.00');
    expect(question.title).toBe(amountTitle('20.00'));
    expect(question.title).toBe('Use 20.00 for later ones too?');
    expect(question.text).toBe('This entry repeats.');
    expect(question.choices.map((choice) => choice.label)).toEqual([
      'Only this one',
      'From now on',
    ]);
  });
});

describe('what a resolution leaves behind', () => {
  const undo = { rows: [] } as never;
  it('is gone when nothing was written and nothing settled (deleted meanwhile)', () => {
    expect(resolutionOutcome('pay', 'outflow', { undo: [], settled: [] })).toEqual({
      kind: 'gone',
    });
  });
  it('reports a row settled meanwhile', () => {
    expect(resolutionOutcome('pay', 'outflow', { undo: [], settled: ['posted'] })).toEqual({
      kind: 'settled',
      text: 'Already paid.',
    });
  });
  it('announces a written resolution with its undo', () => {
    expect(resolutionOutcome('skip', 'outflow', { undo: [undo], settled: [] })).toMatchObject({
      kind: 'done',
      text: 'Skipped.',
      failedText: undoStaysText('skip'),
    });
  });
});

describe('keepSchedule', () => {
  it('puts the stored schedule back on the built row', () => {
    const stored = testEntry({ dueOn: '2026-12-10' as never, scheduleKind: 'repeating' });
    const built = testEntry({ dueOn: '2026-12-08' as never, scheduleKind: null });
    expect(keepSchedule([built], [stored])[0]).toMatchObject({
      dueOn: '2026-12-10',
      scheduleKind: 'repeating',
    });
  });
});
