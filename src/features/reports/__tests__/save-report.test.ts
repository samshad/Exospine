import { civilDate, quarterOf, type ReportPeriod } from '@/domain';
import { describe, expect, it } from 'vitest';

import { clashText, periodLineText, savedReportPath } from '../model/custom-report-texts';

const day = (y: number, m: number, d: number) => {
  const made = civilDate(y, m, d);
  if (!made.ok) throw new Error('bad date');
  return made.value;
};

describe('the Save dialog texts (stories 89, 93; D29)', () => {
  it('says a preset moves with the calendar', () => {
    const rolling: ReportPeriod = { kind: 'rolling', preset: 'this-quarter' };
    expect(periodLineText(rolling)).toBe('Period: This quarter. Moves with the calendar.');
  });

  it('says a stepped period stays fixed, naming it', () => {
    const fixed: ReportPeriod = { kind: 'fixed', period: quarterOf(day(2026, 5, 15)) };
    expect(periodLineText(fixed)).toBe('Period: Q2 2026. Stays fixed.');
  });

  it('words the taken-name error with the name as typed', () => {
    expect(clashText('Q4 Clinic')).toBe('A saved report called "Q4 Clinic" already exists.');
  });

  it('opens a Saved Report at its own address', () => {
    expect(savedReportPath('abc')).toBe('/reports/custom/abc');
  });
});
