// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OLD_PERSON } from './helpers/category-picker';
import { expectExpense, opened, panelOf, SEED } from './helpers/custom-report-search';
import {
  box,
  boxNames,
  noField,
  onReportDay,
  openReport,
  spent,
  storedReport,
  tickedNames,
} from './helpers/report-category-filter';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onReportDay();

describe('the Custom report filters of a person without a business Book, or with the old 12', () => {
  const costs = spent('Flyers', 'cat-business-costs', 900);

  it('has no Business Costs box until an Entry used it (R22)', async () => {
    const { panel } = await opened();
    expect(box(panel, 'Groceries')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1_000)); // the use is counted by now
    await waitFor(() => {
      expect(boxNames(panel)).not.toContain('Business Costs');
    });
  });

  it('has the Business Costs box once an Entry used it (R22)', async () => {
    const { panel } = await opened([...SEED, ...costs]);
    await expectExpense('639.00');
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await waitFor(() => {
      expect(box(panel, 'Business Costs')).not.toBeChecked();
    });
  });

  it('shows Business Costs ticked when a stored report picked it (R22)', async () => {
    openReport('/reports/custom/r1', [
      ...SEED,
      ...storedReport('r1', 'Costs', ['cat-business-costs']),
    ]);
    await screen.findByRole('heading', { name: 'Costs' });
    const panel = await panelOf();
    await waitFor(() => {
      expect(box(panel, 'Business Costs')).toBeChecked();
    });
  });

  it('has no field with the old 12, and a pick stays over a Reload (R19)', async () => {
    const { report, panel } = await opened([
      ...OLD_PERSON,
      ...spent('Apples', 'cat-groceries', 1000),
      ...spent('Checkup', 'cat-health', 8000),
    ]);
    expect(boxNames(panel)).toHaveLength(12);
    expect(noField(panel)).toBeNull();
    await report.user.click(box(panel, 'Health'));
    await expectExpense('80.00');
    report.reload();
    const again = await panelOf();
    await expectExpense('80.00');
    expect(tickedNames(again)).toEqual(['Health']);
    expect(noField(again)).toBeNull();
  });
});
