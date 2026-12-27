import type { Statement } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { accountStatement, testAccount } from '@/db/testing';
import {
  type AccountId,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type ReportFilter,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import {
  endSummaryDay,
  openSummary,
  startSummaryDay,
  startWritten,
} from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const STALE_LINE =
  'This saved report changed since you last opened it, so it shows the saved version.';
const acct = (id: string, name: string): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name, sortOrder: 20 }));
const saved = (filter: Partial<ReportFilter>): readonly Statement[] =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Visa report',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: { ...EMPTY_REPORT_FILTER, ...filter },
        view: DEFAULT_VIEW_SETTINGS,
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
const VISAS = [...ONBOARDED, acct('old', 'Old Visa'), acct('new', 'New Visa')];
const SEED = [...VISAS, ...saved({ accountIds: ['old' as AccountId] })];
const PATH = '/reports/custom/r1';

const searchBox = () => screen.findByLabelText('Name or note contains');
const chip = (name: string) =>
  screen.findByRole('button', { name: `Filter: ${name}. Open filters` });
const noText = (text: string) => screen.queryByText(text);
const typeSearch = async (text: string) => {
  fireEvent.change(await searchBox(), { target: { value: text } });
};

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

/** Opens the report and waits for its start, so the next edit lands. */
async function openReport(seed: readonly Statement[], path = PATH) {
  const opened = openSummary(path, seed);
  await searchBox();
  await startWritten(opened.router);
  return opened;
}

/** A reload: the app drawn again at the same address and history key, with this tab's session kept. */
async function reload(opened: Awaited<ReturnType<typeof openReport>>, seed: readonly Statement[]) {
  const { pathname, search, key } = opened.router.state.location;
  opened.unmount();
  const again = renderApp({ path: `${pathname}${search}`, historyKey: key, seed });
  await searchBox();
  return { ...again, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

/** On the Account page of "Old Visa": merges it into "New Visa" (which invalidates every Saved Report row). */
async function mergeOldIntoNew(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
  const picker = await screen.findByRole('dialog', { name: 'Merge "Old Visa" into' });
  await user.click(within(picker).getByRole('button', { name: /New Visa/ }));
  const confirm = await screen.findByRole('dialog', { name: 'Merge into "New Visa"?' });
  await waitFor(() => {
    expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
  });
  await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
  await screen.findByText('Merged into New Visa');
}

describe('a Saved Report whose stored row changed (P-1, D46)', () => {
  it('opens the saved version on Back after a merge, with the D46 line and no "Deleted account"', async () => {
    const { user, router } = await openReport(SEED);
    await chip('Old Visa');
    await typeSearch('Coffee');
    await screen.findByText('Edited');

    await act(() => router.navigate('/accounts/old'));
    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Old Visa" into' });
    await user.click(within(picker).getByRole('button', { name: /New Visa/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "New Visa"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    await screen.findByText('Merged into New Visa');

    // No draw on the way back offers the merged-away Account to a tap (D46: never a dead id).
    const live: string[] = [];
    const watch = new MutationObserver(() => {
      for (const b of screen.queryAllByRole('button', { name: /Deleted account/ })) {
        if (!b.matches(':disabled')) live.push(router.state.location.search);
      }
    });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true });
    await act(() => router.navigate(-1));
    expect(await chip('New Visa')).toBeVisible();
    watch.disconnect();
    expect(live).toEqual([]);
    const line = await screen.findByText(STALE_LINE);
    expect(line).toHaveAttribute('role', 'status');
    expect(noText('Deleted account')).toBeNull();
    expect(screen.queryByRole('button', { name: /Deleted account/ })).toBeNull();
    expect(noText('Edited')).toBeNull();
    expect(await searchBox()).toHaveValue('');
    expect(router.state.location.search).toContain(`accounts=new`);

    // The next change clears the line.
    await startWritten(router);
    await typeSearch('Tea');
    await screen.findByText('Edited');
    expect(noText(STALE_LINE)).toBeNull();
  });

  it('never draws "Deleted account" at any point on Back after a merge (D46)', async () => {
    const { user, router } = await openReport(SEED);
    await chip('Old Visa');
    await act(() => router.navigate('/accounts/old'));
    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Old Visa" into' });
    await user.click(within(picker).getByRole('button', { name: /New Visa/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "New Visa"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    await screen.findByText('Merged into New Visa');

    let drawn = 0;
    const watch = new MutationObserver(() => {
      if (document.body.textContent.includes('Deleted account')) drawn += 1;
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await act(() => router.navigate(-1));
    expect(await chip('New Visa')).toBeVisible();
    await screen.findByText(STALE_LINE);
    watch.disconnect();
    expect(drawn).toBe(0);
    expect(noText('Deleted account')).toBeNull();
  });

  it('never draws "Deleted account" when opened from the Reports list right after a merge', async () => {
    const { user, router } = await openReport(SEED);
    await act(() => router.navigate('/accounts/old'));
    await mergeOldIntoNew(user);

    await act(() => router.navigate('/reports'));
    const link = await screen.findByRole('link', { name: /Visa report/ });
    let drawn = 0;
    const watch = new MutationObserver(() => {
      if (document.body.textContent.includes('Deleted account')) drawn += 1;
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await user.click(link);
    expect(await chip('New Visa')).toBeVisible();
    watch.disconnect();
    expect(drawn).toBe(0);
  });

  it('draws a fresh Saved Report mounted behind an Entry editor (it never waits for a start)', async () => {
    const { router } = await openReport(SEED);
    const background = { ...router.state.location };
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    const { modalState } = await import('@/shared/lib/modal-route');
    await act(() => router.navigate('/entries/new', { state: modalState(background) }));
    await screen.findByRole('dialog', { name: 'New entry' });
    expect(
      await screen.findAllByRole('heading', { name: 'Visa report', hidden: true }),
    ).not.toHaveLength(0);
  });

  it('draws an ordinary Back at once, with no loading state', async () => {
    const { router } = await openReport(SEED);
    await chip('Old Visa');
    await act(() => router.navigate('/accounts/old'));
    await screen.findByRole('heading', { name: 'Old Visa' });

    let blank = 0;
    const watch = new MutationObserver(() => {
      const onReport = screen.queryByLabelText('Name or note contains') !== null;
      const onAccount = screen.queryByRole('heading', { name: 'Old Visa' }) !== null;
      if (!onReport && !onAccount) blank += 1;
    });
    watch.observe(document.body, { childList: true, subtree: true });
    await act(() => router.navigate(-1));
    expect(await searchBox()).toBeVisible();
    watch.disconnect();
    expect(blank).toBe(0);
    expect(noText(STALE_LINE)).toBeNull();
  });

  it('keeps the edit on a plain Reload and shows no line', async () => {
    const opened = await openReport(SEED);
    await typeSearch('Coffee');
    await screen.findByText('Edited');
    const again = await reload(opened, SEED);
    expect(await searchBox()).toHaveValue('Coffee');
    expect(await again.findByText('Edited')).toBeVisible();
    expect(noText(STALE_LINE)).toBeNull();
  });

  it('keeps a second edit on Reload after Save Changes, with no line', async () => {
    const opened = await openReport(SEED);
    await typeSearch('Coffee');
    await opened.user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "Visa report".')).toBeVisible();
    await waitFor(() => {
      expect(noText('Edited')).toBeNull();
    });
    await typeSearch('Coffee x');
    await screen.findByText('Edited');
    // The stored row is now the saved edit.
    const afterSave = [...VISAS, ...saved({ accountIds: ['old' as AccountId], search: 'Coffee' })];
    await reload(opened, afterSave);
    expect(await searchBox()).toHaveValue('Coffee x');
    expect(await screen.findByText('Edited')).toBeVisible();
    expect(noText(STALE_LINE)).toBeNull();
  });

  it('keeps an edit made after Revert on Reload (story 108)', async () => {
    const opened = await openReport(SEED);
    await typeSearch('Coffee');
    await opened.user.click(await screen.findByRole('button', { name: 'Revert' }));
    await waitFor(() => {
      expect(noText('Edited')).toBeNull();
    });
    await typeSearch('Tea');
    await screen.findByText('Edited');
    await reload(opened, SEED);
    expect(await searchBox()).toHaveValue('Tea');
    expect(await screen.findByText('Edited')).toBeVisible();
    expect(noText(STALE_LINE)).toBeNull();
  });
});
