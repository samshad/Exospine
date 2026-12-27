import { describe, expect, it } from 'vitest';
import { repeatText, schedulePreviewText } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

describe('repeatText', () => {
  it('is singular at 1 and plural otherwise', () => {
    expect(repeatText(1, 'monthly')).toBe('Every 1 month');
    expect(repeatText(2, 'weekly')).toBe('Every 2 weeks');
    expect(repeatText(1, 'daily')).toBe('Every 1 day');
    expect(repeatText(3, 'yearly')).toBe('Every 3 years');
  });
});

describe('schedulePreviewText (story 7)', () => {
  it('says the schedule in plain words, with an optional end', () => {
    const from = day('2027-01-05');
    expect(schedulePreviewText({ every: 1, unit: 'monthly', from, endOn: null })).toBe(
      'Every 1 month from Jan 5, 2027',
    );
    expect(schedulePreviewText({ every: 2, unit: 'weekly', from, endOn: day('2027-06-30') })).toBe(
      'Every 2 weeks from Jan 5, 2027 until Jun 30, 2027',
    );
  });
});
