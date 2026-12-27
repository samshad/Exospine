import { buildFormattingValue, FormattingContext } from '@/components/domain';
import {
  DEFAULT_FORMATTING_SETTINGS,
  EMPTY_REPORT_FILTER,
  type ReportFilter,
  resolveNumberMarks,
} from '@/domain';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

import { useReportPanel } from '../hooks/use-report-panel';

vi.mock('@/db', async (original) => ({
  ...(await original<object>()),
  useDevicePreference: () => ({ data: null, isPending: false }),
  useSetDevicePreference: () => vi.fn(),
}));

const COMMA = {
  ...DEFAULT_FORMATTING_SETTINGS,
  customNumberFormat: true,
  thousandsSeparator: '.',
  decimalSeparator: ',',
} as const;
const DOT = DEFAULT_FORMATTING_SETTINGS;

it.each<[string, Partial<ReportFilter>, Partial<ReportFilter>]>([
  ['bound', { minAmount: '50,00' }, { minAmount: '50.00' }],
  [
    'tax rate',
    { tax: { kind: 'rate', rateText: '7,5' } },
    { tax: { kind: 'rate', rateText: '7.5' } },
  ],
])('never reads a waiting %s with the marks of a newer number format', (_name, before, after) => {
  let settings: typeof COMMA | typeof DOT = COMMA;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <FormattingContext.Provider value={buildFormattingValue(settings, [])}>
      {children}
    </FormattingContext.Provider>
  );
  const filterOf = (typed: Partial<ReportFilter>): ReportFilter => ({
    ...EMPTY_REPORT_FILTER,
    ...typed,
    typedMarks: resolveNumberMarks(settings),
  });
  const { result, rerender } = renderHook(
    ({ filter }) => useReportPanel({ filter, wide: true, readOnly: false }),
    { wrapper, initialProps: { filter: filterOf(before) } },
  );
  settings = DOT;
  rerender({ filter: filterOf(after) });
  expect(result.current.readFilter).toMatchObject({
    ...after,
    typedMarks: resolveNumberMarks(DOT),
  });
});
