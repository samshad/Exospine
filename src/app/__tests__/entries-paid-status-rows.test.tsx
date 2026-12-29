// @vitest-environment jsdom
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  choose,
  listed,
  NOT_PAID,
  NOTE,
  openPaid,
  openPanel,
  PAID,
  press,
  rowsTitled,
  SKIPPED,
  startClock,
} from './helpers/paid-status';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const summary = () => screen.queryByRole('group', { name: 'Summary' });
/** The text beside each day heading that holds money: that day's Net. */
const dayNets = () =>
  screen
    .getAllByRole('heading', { name: /^(Dec \d|Yesterday)/ })
    .map((heading) => heading.parentElement?.textContent ?? '')
    .filter((text) => text.includes('$'));
const rowText = (title: string) => {
  const [button] = rowsTitled(title);
  return (button?.closest('li') ?? button)?.textContent ?? '';
};

describe('Entries paid status: the panel', () => {
  it('offers the three boxes with the hint right before Direction, and the schedule types', async () => {
    const app = openPaid();
    await listed(PAID);
    const panel = await openPanel(app);
    const headings = panel.getAllByRole('heading').map((heading) => heading.textContent);
    expect(headings.indexOf('Paid status')).toBe(headings.indexOf('Direction') - 1);
    expect(panel.getByText('With none ticked, only paid entries show.')).toBeVisible();
    for (const name of ['Paid', 'Not paid', 'Skipped', 'Upcoming', 'Repeating', 'Subscription']) {
      expect(panel.getByRole('checkbox', { name })).not.toBeChecked();
    }
  });
});

describe('Entries paid status: rows and totals', () => {
  it('shows paid rows only, with day Nets and no note, while none is ticked', async () => {
    openPaid();
    await listed(PAID);
    expect(dayNets()).toHaveLength(3);
    expect(screen.queryByText(NOTE)).toBeNull();
    for (const title of PAID) expect(rowText(title)).not.toMatch(/Not paid|Skipped/);
  });

  it('keeps paid rows only when a schedule type alone is chosen', async () => {
    const app = openPaid();
    await choose(app, 'Upcoming', 'Repeating', 'Subscription');
    await listed(['Netflix']);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('lists Not paid alone with tags, the note, and no totals or day Net', async () => {
    const app = openPaid();
    await choose(app, 'Not paid');
    await listed(NOT_PAID);
    expect(screen.getByText(NOTE)).toBeVisible();
    expect(summary()).toBeNull();
    expect(dayNets()).toEqual([]);
    expect(rowText('Rent')).toContain('Not paid');
    expect(rowText('Move')).toContain('Not paid');
    expect(rowText('Instalment')).toContain('Loan payment · Not paid');
    // Headed by the Date (8 Dec), not by the Due date (24 Dec).
    expect(screen.getByRole('heading', { name: /Dec 8/ })).toBeVisible();
    expect(screen.queryByRole('heading', { name: /Dec 24/ })).toBeNull();
  });

  it('lists Skipped alone, tagged, with the note and no totals', async () => {
    const app = openPaid();
    await choose(app, 'Skipped');
    await listed(SKIPPED);
    expect(rowText('Gym')).toContain('Skipped');
    expect(screen.getByText(NOTE)).toBeVisible();
    expect(summary()).toBeNull();
    expect(dayNets()).toEqual([]);
  });

  it('totals Paid + Not paid as Paid alone, and keeps the note', async () => {
    const totals = moneyText('Income $500.00 CAD · Expense $32.00 CAD · Net +$468.00 CAD');
    const paid = openPaid('/entries?status=paid');
    await listed(PAID);
    await waitFor(() => {
      expect(summary()).toHaveTextContent(totals);
    });
    expect(screen.queryByText(NOTE)).toBeNull();
    await choose(paid, 'Not paid');
    await listed([...PAID, ...NOT_PAID]);
    expect(screen.getByText(NOTE)).toBeVisible();
    await waitFor(() => {
      expect(summary()).toHaveTextContent(totals);
    });
    const note = screen.getByText(NOTE);
    const group = within(document.body).getByRole('group', { name: 'Summary' });
    expect(note.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('matches the schedule types by schedule, whatever the Entry kind or status', async () => {
    const app = openPaid();
    await choose(app, 'Paid', 'Not paid', 'Upcoming', 'Subscription');
    await listed(['Netflix', ...NOT_PAID]);
    await press(app, 'Reset');
    await choose(app, 'Skipped', 'Repeating');
    await listed(['Gym']);
  });

  it('keeps Normal to Entries never scheduled, and joins it to a schedule type with OR', async () => {
    const app = openPaid();
    await choose(app, 'Paid', 'Not paid', 'Normal');
    await listed(['Coffee', 'Salary']);
    await press(app, 'Reset');
    await choose(app, 'Normal', 'Subscription');
    await listed(PAID);
  });

  it('takes a row that is paid out of the Not paid list, into the paid rows', async () => {
    const app = openPaid('/entries?status=unpaid');
    await listed(NOT_PAID);
    await press(app, /Rent/);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await app.user.click(await within(dialog).findByRole('button', { name: 'Mark paid' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    await listed(['Instalment', 'Move']);
    await press(app, 'Reset');
    await listed([...PAID, 'Rent']);
  });
});
