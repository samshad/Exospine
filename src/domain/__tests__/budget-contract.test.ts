import { describe, expect, it } from 'vitest';
import * as domain from '..';
import { parseBudgetId } from '..';

describe('Budget contract', () => {
  it('parses a Budget id like every other id and refuses a bad shape', () => {
    expect(parseBudgetId('bud-1_A')).toEqual({ ok: true, value: 'bud-1_A' });
    expect(parseBudgetId('')).toEqual({ ok: false, error: 'invalid-id' });
    expect(parseBudgetId('a b')).toEqual({ ok: false, error: 'invalid-id' });
    expect(parseBudgetId('x'.repeat(65))).toEqual({ ok: false, error: 'invalid-id' });
  });

  it('exports the Budget names from the domain barrel', () => {
    for (const name of [
      'parseBudgetId',
      'validateBudget',
      'SCHEDULE_PRESETS',
      'presetOf',
      'scheduleOfPreset',
      'REPEAT_CAPS',
      'periodAt',
      'periodIndexOf',
      'currentPeriodIndex',
      'budgetEnded',
      'LAST_CIVIL_DATE',
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
    expect(domain.LAST_CIVIL_DATE).toBe('9999-12-31');
  });
});
