import { describe, expect, it } from 'vitest';

import { utcMillis } from '../../dates/instant';
import { entryDefaults } from '../entry';

describe('entryDefaults', () => {
  it('leaves every time, tax, link, schedule and series field empty and stamps both times', () => {
    expect(entryDefaults(utcMillis(5000))).toEqual({
      timeOfDay: null,
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: null,
      taxIsManual: false,
      taxFilingId: null,
      goalTakesOut: false,
      loanInterestAmount: null,
      equivalentAmount: null,
      equivalentCurrency: null,
      transferGroup: null,
      loanId: null,
      goalId: null,
      manualBudgetId: null,
      excludedBudgetIds: [],
      scheduleKind: null,
      dueOn: null,
      repeatEvery: null,
      repeatUnit: null,
      repeatEndOn: null,
      nextOccurrenceCreated: false,
      seriesId: null,
      seriesOn: null,
      seriesDay: null,
      createdAt: utcMillis(5000),
      updatedAt: utcMillis(5000),
    });
  });
});
