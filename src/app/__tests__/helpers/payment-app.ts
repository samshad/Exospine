import { saveKeys, type StartupResult, type Statement } from '@/db';
import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import { utcMillis } from '@/domain';
import { PAYMENT_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { vi } from 'vitest';

import { installmentLoanSeed } from './installment-seed';
import type { Storage } from './payment-faults';
import { memoryStart, ONBOARDED, renderApp } from './render-app';
import { editor } from './schedule-app';

const PATHS = {
  'Pay now': '/entries/scheduled',
  'Pay all due': '/entries/scheduled',
  'Mark paid': '/entries/i2',
  'Record payment': '/plan/loans/l1',
  'Auto-pay': '/entries/scheduled',
} as const;

/** Every way to pay an Installment. */
export type Way = keyof typeof PATHS;
export const WAYS = Object.keys(PATHS) as Way[];

/** What a press met: it was done, its button was off, or the row, button or dialog was gone. */
type Press = 'pressed' | 'off' | 'gone';

/** Time for what is still running to end, and for a text that should not come to show itself. */
const settle = (ms = 200) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

/** Whether a button of the Scheduled page is in the row of the due Installment. */
const isDue = (button: HTMLElement) => button.closest('li')?.textContent.includes('Dec 5') === true;

/**
 * The whole app over a Loan with one due Installment (i2, 250.00 due 5 Dec) and three later ones,
 * ready for `press` to pay it in one `way`; `client` is its storage, to break. `more` is stored too.
 */
export async function openPayment(way: Way, more: readonly Statement[] = []) {
  const client = await createMemoryClient();
  const seed = [...ONBOARDED, ...installmentLoanSeed(), ...more];
  const base = memoryStart(seed, createMemoryStorage(), () => Promise.resolve(client));
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  renderApp({
    path: PATHS[way],
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** The open editor of the due Installment, ready for Mark paid. */
  const chooseAccount = async () => {
    const dialog = await editor('Edit entry');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /Cash/ }));
  };
  /** After its editor closed: opens the due Installment again, from the Scheduled page. */
  const openAgain = async () => {
    await user.click(await screen.findByRole('link', { name: 'Scheduled' }));
    const rows = await screen.findAllByRole('button', { name: /Car loan/ });
    const due = rows.find(isDue);
    if (due === undefined) throw new Error('the due Installment is not listed');
    await user.click(due);
    await chooseAccount();
    await settle();
  };
  if (way === 'Mark paid') {
    await chooseAccount();
  } else if (way === 'Record payment') {
    await user.click(await screen.findByRole('button', { name: 'Record Payment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pay loan' });
    const amount = await within(dialog).findByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '250');
  } else {
    await screen.findAllByRole('button', { name: 'Pay now' });
  }
  await settle();
  // Only now, so that the run at app open pays nothing.
  if (way === 'Auto-pay') {
    await client.transaction([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
  }

  const button = (): HTMLElement | undefined => {
    const name = way === 'Record payment' ? 'Pay' : way;
    const all = screen.queryAllByRole('button', { name });
    // The next Installments have a Pay now too: only the due one is meant.
    return way === 'Pay now' ? all.find(isDue) : all[0];
  };
  const press = async (): Promise<Press> => {
    if (way === 'Auto-pay') {
      // The tab comes back.
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      return 'pressed';
    }
    const found = button();
    if (found === undefined) return 'gone';
    if (found.hasAttribute('disabled')) return 'off';
    await user.click(found);
    return 'pressed';
  };

  let read = toast.getHistory().length;
  /** The toasts since `forget`, the error in the dialog, and the line about changes not saved. */
  const said = (): string[] => {
    const toasts = toast.getHistory().slice(read);
    const lines = [
      ...screen.queryAllByText(PAYMENT_FAILED_TEXT),
      ...screen.queryAllByText(/not saved\. Retrying/),
    ].map((one) => one.textContent);
    return [
      ...toasts.map((one) => ('title' in one && typeof one.title === 'string' ? one.title : '')),
      ...new Set(lines),
    ];
  };
  const forget = () => {
    read = toast.getHistory().length;
  };
  /** Payments written and Installments still waiting. */
  const counts = async () => {
    const rows = await client.query<{ status: string }>(
      "SELECT status FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'",
    );
    const waiting = rows.filter(({ status }) => status === 'scheduled').length;
    return { paid: rows.length - waiting, waiting };
  };
  /** The Save Tracker tries everything it kept again, as it does every 30 s. */
  const retry = () =>
    act(async () => {
      await opened[0]?.tracker.write(saveKeys.preference('retry'), [
        { sql: 'DELETE FROM entries WHERE 0' },
      ]);
    });
  const [database] = opened;
  if (database === undefined) throw new Error('the app did not open');
  const storage: Storage = { reads: database.client, writes: client };
  /** This tab may save no more: what it kept is dropped. */
  const stop = () =>
    act(async () => {
      opened[0]?.tracker.stop();
      await Promise.resolve();
    });
  return { storage, press, said, forget, counts, retry, settle, openAgain, stop };
}
