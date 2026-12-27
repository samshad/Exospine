import type { StartupResult } from '@/db';
import { entrySeed } from '@/db/testing';
import type { CivilDate } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, renderApp } from './helpers/render-app';
import { setDate, startClock } from './helpers/schedule-app';
import { purchase, sale, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  vi.useRealTimers();
});

const QUESTION = 'Change a filed return?';
const PROMPT = 'Discard changes?';
const BILL_DAY = '2026-12-10' as CivilDate;
const bill = purchase('s1', {
  status: 'scheduled',
  scheduleKind: 'upcoming',
  occurredOn: BILL_DAY,
  dueOn: BILL_DAY,
});

/** The editor of `s1` with `/entries` before it in history. */
async function open(entry: typeof bill) {
  let result: StartupResult | undefined;
  const base = memoryStart(taxSeed(taxFiling('q3'), ...entrySeed([entry])));
  const { router } = renderApp({
    path: '/entries/s1',
    from: '/entries',
    start: async () => (result ??= await base()),
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
  const amount = await within(editor).findByLabelText('Amount');
  const saved = async () => {
    if (result?.kind !== 'ready') throw new Error('not ready');
    return result.database.client.query('SELECT * FROM entries');
  };
  const back = () => act(() => router.navigate(-1));
  return { router, user, editor, amount, saved, back };
}

it.each([
  ['Save', 'the editor asks', sale('s1')],
  ['Mark paid', 'the host asks', bill],
])('Back on the question of %s goes back to the form with its edits (%s)', async (name, _, row) => {
  const { router, user, editor, amount, saved, back } = await open(row);
  const before = await saved();
  if (name === 'Mark paid') setDate(editor, '2026-08-10');
  await user.clear(amount);
  await user.type(amount, '200');
  const button = within(editor).getByRole('button', { name });
  await user.click(button);
  await screen.findByRole('dialog', { name: QUESTION });

  let prompted = false;
  const watch = new MutationObserver(() => {
    prompted ||= screen.queryByText(PROMPT) !== null;
  });
  watch.observe(document.body, { childList: true, subtree: true });
  await back();
  await waitFor(() => {
    expect(screen.queryByText(QUESTION)).toBeNull();
  });
  await waitFor(() => {
    expect(button).toHaveFocus();
  });
  watch.disconnect();
  expect(prompted).toBe(false);
  expect(router.state.location.pathname).toBe('/entries/s1');
  expect(amount).toHaveValue('200');
  expect(await saved()).toEqual(before);
  expect(document.querySelector('[data-sonner-toast]')).toBeNull();

  // The question can be asked again, and with none open Back asks as usual.
  await user.click(button);
  await user.click(await screen.findByRole('button', { name: 'Go back' }));
  await waitFor(() => {
    expect(screen.queryByText(QUESTION)).toBeNull();
  });
  await back();
  expect(await screen.findByText(PROMPT)).toBeInTheDocument();
});

const FILED_DAY = '2026-08-10' as CivilDate;
const filedBill = { ...bill, occurredOn: FILED_DAY, dueOn: FILED_DAY };

describe.each([
  ['Mark paid', filedBill],
  ['Delete', sale('s1')],
])('%s with no edit in the form', (name, row) => {
  async function ask() {
    const opened = await open(row);
    const button = within(opened.editor).getByRole('button', { name });
    await opened.user.click(button);
    await screen.findByRole('dialog', { name: QUESTION });
    return { ...opened, button, before: await opened.saved() };
  }

  it('Back closes only the question, and the next Back leaves', async () => {
    const { router, button, saved, back, before } = await ask();
    await back();
    await waitFor(() => {
      expect(screen.queryByText(QUESTION)).toBeNull();
    });
    expect(router.state.location.pathname).toBe('/entries/s1');
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
    expect(screen.queryByText(PROMPT)).toBeNull();
    expect(await saved()).toEqual(before);

    await back();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(screen.queryByText(PROMPT)).toBeNull();
    expect(await saved()).toEqual(before);
  });

  it('a yes writes and leaves', async () => {
    const { router, user, saved, before } = await ask();
    await user.click(screen.getByRole('button', { name: /anyway/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    await waitFor(async () => {
      expect(await saved()).not.toEqual(before);
    });
  });

  it('a yes in a form opened over a page goes back to that page', async () => {
    const { router, user, saved } = await open(row);
    await act(() => router.navigate('/entries/s1', { state: { background: '/entries' } }));
    const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
    const before = await saved();
    await user.click(await within(editor).findByRole('button', { name }));
    await user.click(await screen.findByRole('button', { name: /anyway/ }));
    await waitFor(async () => {
      expect(await saved()).not.toEqual(before);
    });
    // This form closes by a step back, which the router cannot tell from the phone's Back.
    await waitFor(() => {
      expect(router.state.historyAction).toBe('POP');
    });
    expect(screen.queryByText(PROMPT)).toBeNull();
  });

  it('the question does not hold a move that the app starts', async () => {
    const { router, saved, before } = await ask();
    await act(() => router.navigate('/entries'));
    expect(router.state.location.pathname).toBe('/entries');
    await waitFor(() => {
      expect(screen.queryByText(QUESTION)).toBeNull();
    });
    expect(await saved()).toEqual(before);
  });
});
