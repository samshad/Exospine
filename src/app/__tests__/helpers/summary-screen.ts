import type { Statement } from '@/db';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { useBookScopeStore } from '../../state/book-scope-store';
import { renderApp } from './render-app';
import { SUMMARY_SEED } from './summary-seed';

/** Fake time (default Dec 15, 2026, 11:00 in Halifax), a wide screen and an empty tab session. */
export function startSummaryDay(at = '2026-12-15T15:00:00Z'): void {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(at));
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  window.sessionStorage.clear();
}

export function endSummaryDay(): void {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
}

export function openSummary(path = '/reports/summary', seed: readonly Statement[] = SUMMARY_SEED) {
  const rendered = renderApp({ path, historyKey: 'k1', seed });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

/**
 * Waits until a report opened by a bare path has put its state in the address and drawn it. The
 * screen keeps its controls shut until then, so a test that edits at once waits here first.
 */
export async function startWritten(router: {
  state: { location: { search: string } };
}): Promise<void> {
  await waitFor(() => {
    expect(router.state.location.search).toContain('period=');
    const groups = document.querySelectorAll('fieldset');
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) expect(group).toBeEnabled();
  });
}

export const block = (currency: string) => screen.findByRole('region', { name: currency });

/** The text of a row of one currency's block, such as "Expense$15.00 CAD". */
export async function row(currency: string, label: string): Promise<string> {
  const term = await within(await block(currency)).findByText(label, { selector: 'dt' });
  return term.parentElement?.textContent ?? '';
}

/** The text of a waiting link of one currency's block, such as "Overdue · in $0.00 CAD · out $12.00 CAD". */
export async function waitingRow(
  currency: string,
  label: 'Overdue' | 'Due later',
): Promise<string> {
  const link = await within(await block(currency)).findByRole('link', {
    name: new RegExp(`^${label}`),
  });
  return link.textContent;
}
