import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import {
  endSummaryDay,
  openSummary,
  startSummaryDay,
  startWritten,
} from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const STATE: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const SEED = [
  ...ONBOARDED,
  ...createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Q4 Clinic',
      state: STATE,
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  ),
];

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(320);
});
afterEach(() => {
  endSummaryDay();
});

const headerOf = async () => {
  const header = (await screen.findByRole('heading', { level: 1 })).closest('header');
  if (header === null) throw new Error('The page header is missing');
  return header;
};
const shown = async () =>
  within(await headerOf())
    .getAllByRole('button')
    .map((button) => button.textContent);

describe('the header at 320 px (story 111)', () => {
  it('unsaved: "Save Report" and "Filters", with "CSV" in "More"', async () => {
    const { user } = openSummary('/reports/custom?period=rp-this-month&view=list', ONBOARDED);
    await screen.findByRole('heading', { name: 'Custom Report' });
    expect(await shown()).toEqual(['Save Report', 'Filters', 'More']);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['CSV']);
  });

  it('saved and unchanged: "Filters", with "CSV", "Rename", "Delete" in "More"', async () => {
    const { user } = openSummary('/reports/custom/r1', SEED);
    await screen.findByRole('heading', { name: 'Q4 Clinic' });
    expect(await shown()).toEqual(['Filters', 'More']);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'CSV',
      'Rename',
      'Delete',
    ]);
  });

  it('saved and edited: "Save Changes" and "Filters", with the rest in "More", nothing wider than the body', async () => {
    const { user, container, router } = openSummary('/reports/custom/r1', SEED);
    await screen.findByRole('heading', { name: 'Q4 Clinic' });
    await startWritten(router);
    const [previous] = await screen.findAllByRole('button', { name: /^Previous period/ });
    if (previous === undefined) throw new Error('No period arrow');
    await user.click(previous);
    await screen.findByText('Edited');
    expect(await shown()).toEqual(['Save Changes', 'Filters', 'More']);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'CSV',
      'Save as new…',
      'Revert',
      'Rename',
      'Delete',
    ]);
    const wide = [...container.querySelectorAll<HTMLElement>('*')].filter(
      (el) => Number.parseFloat(el.style.width) > 320,
    );
    expect(wide).toEqual([]);
  });

  it('keeps the actions row wrapping below 360 px', async () => {
    openSummary('/reports/custom/r1', SEED);
    const filters = await screen.findByRole('button', { name: 'Filters' });
    expect(filters.parentElement).toHaveClass(
      'flex-wrap',
      'max-[359px]:w-full',
      'max-[359px]:flex-col',
    );
  });

  it('shows every action at 640 px and up', async () => {
    mockMediaWidth(640);
    openSummary('/reports/custom/r1', SEED);
    await screen.findByRole('heading', { name: 'Q4 Clinic' });
    expect(await shown()).toEqual(['CSV', 'Filters', 'Rename', 'Delete']);
  });
});
