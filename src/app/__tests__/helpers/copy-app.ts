import { entrySeed } from '@/db/testing';
import { DEFAULT_ACCOUNT_ID } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { account, lunch } from './bin-app';
import { openKeptApp } from './kept-app';

const old = { accountId: 'old' as never, categoryId: 'cat-groceries' as never };

/** Entries One, Two and Three on a Closed Account, Other on an open one, and Savings to copy to. */
export async function openCopyApp() {
  const app = await openKeptApp('/entries', [
    account('sav', 'Savings'),
    account('old', 'Old', true),
    ...entrySeed([
      lunch('e1', { ...old, title: 'One' }),
      lunch('e2', { ...old, title: 'Two' }),
      lunch('e4', { ...old, title: 'Three' }),
      lunch('e3', { title: 'Other', accountId: DEFAULT_ACCOUNT_ID }),
    ]),
  ]);
  const dialog = () => within(screen.getByRole('dialog', { name: 'Copy to account' }));
  const button = () => dialog().getByRole('button', { name: 'Copy' });
  const noDialog = () =>
    waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  /** Opens the Copy dialog from the one button now in reach, with Savings picked. */
  const pickSavings = async () => {
    await app.user.click(await screen.findByRole('button', { name: 'Copy to account…' }));
    await screen.findByRole('dialog', { name: 'Copy to account' });
    await app.user.click(dialog().getByRole('combobox', { name: 'Account' }));
    await app.user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
    await app.settle();
  };
  return {
    ...app,
    dialog,
    button,
    noDialog,
    pickSavings,
    /** Turns the checkbox of every row with one of these titles; a copy on Savings is never copied. */
    select: async (...titles: readonly string[]) => {
      for (const title of titles) {
        const boxes = await screen.findAllByRole('checkbox', { name: `Select ${title}` });
        for (const box of boxes) await app.user.click(box);
      }
    },
    /** Opens the editor of one Entry. */
    edit: async (title: string) => {
      await app.user.click(await screen.findByRole('button', { name: new RegExp(title) }));
      const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
      await within(editor).findByLabelText('Amount');
    },
    /** Presses Copy as it stands: a button that is off does nothing. */
    press: async () => {
      const copy = button();
      act(() => {
        copy.click();
      });
      await app.settle();
    },
    cancel: async () => {
      await app.user.click(dialog().getByRole('button', { name: 'Cancel' }));
    },
    copies: async () =>
      (
        await app.query<{ title: string }>(
          "SELECT title FROM entries WHERE account_id = 'sav' ORDER BY title",
        )
      ).map((row) => row.title),
  };
}
