import type { StartupResult } from '@/db';
import {
  accountStatement,
  entrySeed,
  savedTitleSeed,
  testAccount,
  testEntry,
  testSavedTitle,
  testTransfer,
} from '@/db/testing';
import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

// The word joiner a shown amount carries after its sign, written out and not imported from the app.
const PASTED = 'Refund \u2212\u2060$12.50';
const CLEAN = 'Refund \u2212$12.50';

const DAY = '2026-12-10' as CivilDate;
const CHEQUING = testAccount({ id: 'chq' as AccountId, name: 'Chequing' });
// Every Entry here is 10.00, so an amount of 12.50 can only be found in a title or a note.
const TEN = 1000 as MinorUnits;
const SEED = [
  ...ONBOARDED,
  accountStatement(CHEQUING),
  ...entrySeed([testEntry({ id: 'rent' as EntryId, title: 'Rent', amount: TEN, occurredOn: DAY })]),
];
const PAIR = entrySeed(
  testTransfer('tg', DEFAULT_ACCOUNT_ID, CHEQUING.id, {
    title: 'Float',
    amount: TEN,
    occurredOn: DAY,
  }),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

function open(path: string, seed = SEED) {
  const base = memoryStart(seed);
  let result: StartupResult | undefined;
  const { router } = renderApp({ path, start: async () => (result ??= await base()) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** The different texts of `column` stored in every row but Rent. */
  const stored = async (column: 'title' | 'note') => {
    if (result?.kind !== 'ready') throw new Error('not ready');
    const rows = await result.database.client.query(
      `SELECT DISTINCT ${column} AS text FROM entries WHERE id <> 'rent'`,
    );
    return rows.map((row) => row.text);
  };
  /**
   * Pastes `text` into the Entries search and waits until Rent is filtered away. It searches where
   * the closed box left the person: one more `router.navigate('/entries')` here would open a second,
   * clean list, and a slow render of that one wipes the pasted words.
   */
  const search = async (text: string) => {
    await screen.findByRole('button', { name: /Rent/ });
    expect(router.state.location.pathname).toBe('/entries');
    const field = screen.getByRole('textbox', { name: /^Search by name/ });
    await user.click(field);
    await user.paste(text);
    expect(field).toHaveValue(text);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Rent/ })).not.toBeInTheDocument();
    });
  };
  const paste = async (dialog: HTMLElement, label: string) => {
    const field = within(dialog).getByLabelText(label);
    await user.clear(field);
    await user.click(field);
    await user.paste(PASTED);
  };
  return { user, stored, search, paste };
}

const save = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Save' });

async function saved() {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
}

async function openNew(seed = SEED) {
  const app = open('/entries/new', seed);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await app.user.type(await within(dialog).findByLabelText('Amount'), '10');
  return { ...app, dialog };
}

async function openTransfer() {
  const app = open('/entries/tg-out', [...SEED, ...PAIR]);
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Title (optional)');
  return { ...app, dialog };
}

describe('A shown amount pasted into a title or note', () => {
  it('is stored clean in an Entry title, fills the Category, and the same paste finds it', async () => {
    const rule = testSavedTitle({ pattern: CLEAN });
    const { user, dialog, paste, stored, search } = await openNew([
      ...SEED,
      ...savedTitleSeed([rule]),
    ]);
    await paste(dialog, 'Title (optional)');
    expect(within(dialog).getByRole('button', { name: 'Groceries' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(save(dialog));
    await saved();
    expect(await stored('title')).toEqual([CLEAN]);
    await search(PASTED);
    expect(await screen.findByRole('button', { name: /Refund.*10\.00/ })).toBeInTheDocument();
  });

  it('is stored clean in an Entry note, and the same paste finds it', async () => {
    const { user, dialog, paste, stored, search } = await openNew();
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Kettle');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'More options' }));
    await paste(dialog, 'Note (optional)');
    await user.click(save(dialog));
    await saved();
    expect(await stored('note')).toEqual([CLEAN]);
    await search(PASTED);
    expect(await screen.findByRole('button', { name: /Kettle.*10\.00/ })).toBeInTheDocument();
  });

  it('is stored clean in a Transfer title', async () => {
    const { user, dialog, paste, stored } = await openTransfer();
    await paste(dialog, 'Title (optional)');
    await user.click(save(dialog));
    await saved();
    expect(await stored('title')).toEqual([CLEAN]);
  });

  it('is stored clean in a Transfer note', async () => {
    const { user, dialog, paste, stored } = await openTransfer();
    await paste(dialog, 'Note (optional)');
    await user.click(save(dialog));
    await saved();
    expect(await stored('note')).toEqual([CLEAN]);
  });

  it('is stored clean in a Correct balance title', async () => {
    const { user, paste, stored } = open('/accounts/chq');
    await user.click(await screen.findByRole('button', { name: 'Correct balance' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct balance' });
    await within(dialog).findByText('Balance now');
    await user.type(within(dialog).getByLabelText('Counted balance'), '10');
    await paste(dialog, 'Title (optional)');
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    await saved();
    expect(await stored('title')).toEqual([CLEAN]);
  });

  it('is stored clean when it comes from a picked Saved Title', async () => {
    const rule = testSavedTitle({ pattern: PASTED });
    const { user, dialog, stored } = await openNew([...SEED, ...savedTitleSeed([rule])]);
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Refund');
    await user.click(await within(dialog).findByRole('button', { name: /^Refund/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(save(dialog));
    await saved();
    expect(await stored('title')).toEqual([CLEAN]);
  });

  it('is found in a stored title that already holds the joiner', async () => {
    const old = testEntry({ title: PASTED, amount: TEN, occurredOn: DAY });
    const { search } = open('/entries', [...SEED, ...entrySeed([old])]);
    await search(CLEAN);
    expect(await screen.findByRole('button', { name: /Refund.*10\.00/ })).toBeInTheDocument();
  });
});
