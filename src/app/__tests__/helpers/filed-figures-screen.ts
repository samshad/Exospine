/** What the screen tests of the filed figures share. */
import { entrySeed } from '@/db/testing';
import type { CivilDate, Entry, MinorUnits } from '@/domain';
import { act, cleanup, screen, within } from '@testing-library/react';
import { vi } from 'vitest';

import { useBookScopeStore } from '../../state/book-scope-store';
import { sale, taxSeed } from './tax-entry-seed';
import {
  type App,
  closed,
  markButton,
  open,
  press,
  refresh,
  report,
  section,
} from './tax-filing-screen';

export { press };

export function setUp() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
}

export function cleanUp() {
  cleanup();
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
}

export const openQ1 = '/reports/tax?period=2026-Q1&book=all';
export const MARK_Q1 = 'Mark Q1 2026 as Filed';

/** A March sale of 1,120.00 with 120.00 tax in it, `count` times. */
export const marchSeed = (over: Partial<Record<'amount', number>> = {}, count = 1) => {
  const march: Partial<Entry> = {
    occurredOn: '2026-03-10' as CivilDate,
    amount: (over.amount ?? 112000) as MinorUnits,
    taxAmount: 12000 as MinorUnits,
  };
  const sales = Array.from({ length: count }, (_, index) => sale(`March${String(index)}`, march));
  return taxSeed(...entrySeed(sales));
};

/** Raises the March invoice's tax, and with it its amount. */
export async function changeMarch(app: App, tax = 13400) {
  await app.run(`UPDATE entries SET amount = ${String(112000 + tax - 12000)},
    tax_amount = ${String(tax)}`);
  await refresh();
}

export const keptInDatabase = async (app: App) =>
  (await app.run('SELECT filed_figures AS kept FROM tax_filings')).map(
    (row) => (row as { kept: string | null }).kept,
  );

export const dialog = () => within(screen.getByRole('dialog'));
export const tickBox = (name: string) => dialog().getByRole('checkbox', { name });

/** The filing section of the page once its period is marked. */
export const filing = async () => within(await section('Filed on Dec 12, 2026'));

/** Q1 marked as filed at 120.00, and the dialog gone. */
export async function filedMarch(): Promise<App> {
  const app = open(openQ1, { only: marchSeed() });
  await app.user.click(await markButton(MARK_Q1));
  await press(app, 'Mark Filed');
  await closed();
  await section('Filed on Dec 12, 2026');
  return app;
}

export async function applyFilter(app: App, account: string) {
  await app.user.click(await within(await report()).findByRole('button', { name: 'Filters' }));
  const panel = await screen.findByRole('dialog', { name: 'Filters' });
  await app.user.click(await within(panel).findByRole('checkbox', { name: account }));
  await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
  await closed();
}
