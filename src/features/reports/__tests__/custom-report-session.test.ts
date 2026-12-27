import { DEFAULT_VIEW_SETTINGS } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_CUSTOM_REPORT_SESSION,
  isCustomReportSession,
  sessionView,
} from '../model/custom-report-data';

describe('the tab session of a Custom Report', () => {
  it('keeps the typed parts when its view settings are bad, and reads the view as null', () => {
    const stored = {
      ...EMPTY_CUSTOM_REPORT_SESSION,
      search: 'milk',
      view: { groupBy: 'nonsense' },
    };
    expect(isCustomReportSession(stored)).toBe(true);
    expect(sessionView(stored)).toBeNull();
  });

  it('reads good view settings as they are, and absent ones as null', () => {
    const good = { ...EMPTY_CUSTOM_REPORT_SESSION, view: DEFAULT_VIEW_SETTINGS };
    expect(sessionView(good)).toEqual(DEFAULT_VIEW_SETTINGS);
    expect(sessionView(EMPTY_CUSTOM_REPORT_SESSION)).toBeNull();
  });
});
