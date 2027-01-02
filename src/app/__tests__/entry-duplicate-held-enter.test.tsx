/** Enter held on "Duplicate" in the Entry form (#987). A held key repeats and is never let go. */
import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, EntryId } from '@/domain';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onToday } from './helpers/category-picker';
import { openCounting } from './helpers/held-count';
import { ONBOARDED } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

// jsdom stamps events with the date, a browser with the page's clock.
const stamp = (event: Event) => {
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
};
beforeEach(() => {
  window.addEventListener('keydown', stamp, true);
});
afterEach(() => {
  window.removeEventListener('keydown', stamp, true);
});

const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

/**
 * One repeat of the held Enter, as a browser does it: a \`keydown\` with \`repeat\` on whatever has the
 * focus, and, unless it was refused, a press of the button or a send of the form of the field.
 */
function repeatEnter() {
  const target = document.activeElement ?? document.body;
  const taken = fireEvent.keyDown(target, { key: 'Enter', repeat: true });
  if (!taken) return;
  act(() => {
    if (target instanceof HTMLButtonElement) target.click();
    else if (target instanceof HTMLInputElement) target.form?.requestSubmit();
  });
}

const LUNCH: readonly Statement[] = [
  ...ONBOARDED,
  ...entrySeed([testEntry({ id: 'lunch' as EntryId, title: 'Lunch' })]),
];
const MOVE: readonly Statement[] = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 })),
  ...entrySeed([...testTransfer('move', 'default' as AccountId, 'sav' as AccountId)]),
];

async function holdOnDuplicate(path = '/entries/lunch', seed = LUNCH, held = false) {
  const app = openCounting(path, seed, { held });
  const stored = async () => (await app.query('SELECT id FROM entries')).length;
  const editing = await screen.findByRole('dialog', { name: 'Edit entry' });
  const duplicate = await within(editing).findByRole('button', { name: 'Duplicate' });
  duplicate.focus();
  await app.user.keyboard('{Enter>}');
  return { app, stored };
}

const amountField = async () => {
  const form = await screen.findByRole('dialog', { name: 'New entry' });
  return within(form).findByLabelText('Amount');
};

async function repeatSeveralTimes() {
  for (let i = 0; i < 4; i += 1) {
    repeatEnter();
    await wait(200);
  }
}

describe('Enter held on "Duplicate" (#987)', () => {
  it('stores no second Entry and leaves the focus on Amount; a new Enter saves at once', async () => {
    const { app, stored } = await holdOnDuplicate();
    const amount = await amountField();
    await waitFor(() => {
      expect(amount).toHaveFocus();
    });

    await repeatSeveralTimes();

    expect(await stored()).toBe(1);
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
    expect(amount).toHaveFocus();

    // Let go and press again: this one counts.
    await app.user.keyboard('{/Enter}');
    await app.user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await stored()).toBe(2);
  });

  it('stores no second Transfer and keeps the focus, with the count held from the start', async () => {
    const { app, stored } = await holdOnDuplicate('/entries/move-out', MOVE, true);
    const form = await screen.findByRole('dialog', { name: 'New entry' });
    const amount = await amountField();
    await waitFor(() => {
      expect(form).toContainElement(document.activeElement as HTMLElement);
    });
    await wait(100);
    // Where the copy's form put the focus.
    const put = document.activeElement;

    await repeatSeveralTimes();
    await app.answer();
    await repeatSeveralTimes();

    // A Transfer is stored as two rows.
    expect(await stored()).toBe(2);
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
    expect(put).toHaveFocus();

    // Let go, go to Amount and press again: this one counts.
    await app.user.keyboard('{/Enter}');
    await app.user.click(amount);
    await app.user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await stored()).toBe(4);
  });
});
