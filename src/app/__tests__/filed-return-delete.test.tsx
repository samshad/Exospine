import { entrySeed } from '@/db/testing';
import type { CivilDate } from '@/domain';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { sale, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const ASKED =
  'This entry is dated inside Q3 2026, which you already filed. Deleting it changes that return.';
/** Outside Q3 2026, so no filing covers it. */
const LATER = '2026-11-05' as CivilDate;

/** The app over the filed quarter with `s1` inside it and `s2` after it. */
function open(path: string) {
  const seed = taxSeed(
    taxFiling('q3'),
    ...entrySeed([sale('s1'), sale('s2', { occurredOn: LATER })]),
  );
  const app = openFiled(path, seed);
  const stored = () =>
    app.rows<{ id: string; amount: number }>('SELECT id, amount FROM entries ORDER BY id');
  return { ...app, stored };
}

const BOTH = [
  { id: 's1', amount: 11300 },
  { id: 's2', amount: 11300 },
];

/** The open editor, once its form is there. */
async function editor() {
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  const amount = await within(dialog).findByLabelText('Amount');
  const date = within(dialog).getByLabelText('Pick a date');
  const remove = within(dialog).getByRole('button', { name: 'Delete' });
  return { dialog, amount, date, remove };
}

const question = () => screen.findByRole('dialog', { name: 'Change a filed return?' });
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Edit entry' })).not.toBeInTheDocument();
  });

describe('Delete of a Covered Entry in the editor', () => {
  it('asks before anything is written; "Delete anyway" deletes and Undo asks nothing', async () => {
    const { user, stored } = open('/entries/s1');
    const { dialog, remove } = await editor();
    await user.click(remove);
    const asked = await question();
    expect(asked).toHaveTextContent(ASKED);
    expect(within(asked).getByRole('button', { name: 'Go back' })).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    expect(await stored()).toEqual(BOTH);
    expect(screen.queryByText('Entry deleted')).not.toBeInTheDocument();
    await user.click(within(asked).getByRole('button', { name: 'Delete anyway' }));
    await closed();
    expect(await screen.findByText('Entry deleted')).toBeInTheDocument();
    expect(await stored()).toEqual([BOTH[1]]);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await stored()).toEqual(BOTH);
    });
    expect(
      screen.queryByRole('dialog', { name: 'Change a filed return?' }),
    ).not.toBeInTheDocument();
  });

  it('"Go back" keeps the editor and its unsaved edit, and Delete asks again', async () => {
    const { user, stored } = open('/entries/s1');
    const { dialog, amount, remove } = await editor();
    await user.clear(amount);
    await user.type(amount, '200');
    await user.click(remove);
    await user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    expect(dialog).toBeInTheDocument();
    expect(amount).toHaveValue('200');
    expect(await stored()).toEqual(BOTH);
    expect(screen.queryByText('Entry deleted')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    await user.click(remove);
    await user.click(within(await question()).getByRole('button', { name: 'Delete anyway' }));
    await closed();
    expect(await stored()).toEqual([BOTH[1]]);
  });

  it('asks when the saved date is covered, whatever the form now says', async () => {
    const { user, stored } = open('/entries/s1');
    const { date, remove } = await editor();
    fireEvent.change(date, { target: { value: LATER } });
    await user.click(remove);
    expect(await question()).toHaveTextContent(ASKED);
    expect(await stored()).toEqual(BOTH);
  });

  // Guard only: red when `useDeleteEntryAction` judges the saved row with the form's date.
  it('does not ask when only the unsaved date on the form is covered', async () => {
    const { user, stored } = open('/entries/s2');
    const { date, remove } = await editor();
    fireEvent.change(date, { target: { value: '2026-08-10' } });
    await user.click(remove);
    await closed();
    expect(await screen.findByText('Entry deleted')).toBeInTheDocument();
    expect(await stored()).toEqual([BOTH[0]]);
  });

  it('deletes an uncovered Entry at once, though the same filing asks for a covered one', async () => {
    const { user, stored, router } = open('/entries/s2');
    const uncovered = await editor();
    await user.click(uncovered.remove);
    expect(
      screen.queryByRole('dialog', { name: 'Change a filed return?' }),
    ).not.toBeInTheDocument();
    await closed();
    expect(await screen.findByText('Entry deleted')).toBeInTheDocument();
    expect(await stored()).toEqual([BOTH[0]]);
    await act(() => router.navigate('/entries/s1'));
    const covered = await editor();
    await user.click(covered.remove);
    expect(await question()).toHaveTextContent(ASKED);
    expect(await stored()).toEqual([BOTH[0]]);
  });
});
