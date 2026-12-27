import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from './helpers/bin-app';
import { openCopyApp } from './helpers/copy-app';
import { KEPT_LINE } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type CopyApp = Awaited<ReturnType<typeof openCopyApp>>;

let app: CopyApp;
beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
  app = await openCopyApp();
});
afterEach(() => {
  // What still waits is given up, so that no row stays held for the next test.
  app.stop();
  vi.useRealTimers();
});

const ONE_SET = ['One', 'Two'];

/** One and Two selected and copied to Savings, which storage refused. */
async function refusedBulkCopy() {
  await app.select(...ONE_SET);
  await app.pickSavings();
  app.refuse();
  await app.press();
}

/** One copied from its editor, which storage refused; the editor is closed again. */
async function refusedEntryCopy() {
  await app.edit('One');
  await app.pickSavings();
  app.refuse();
  await app.press();
  await app.user.click(screen.getByText('Close', { selector: 'button' }));
  await app.noDialog();
}

/** Copy is off and the dialog says why. */
function expectHeld() {
  expect(app.button()).toBeDisabled();
  expect(app.dialog().getByText(KEPT_LINE)).toBeVisible();
}

function expectFree() {
  expect(app.button()).toBeEnabled();
  expect(app.dialog().queryByText(KEPT_LINE)).toBeNull();
}

describe('A copy of the selected rows that storage refuses', () => {
  it('is stored once when Copy is pressed again', async () => {
    await refusedBulkCopy();
    await app.press();
    await app.mend();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('closes the dialog that pressed when it lands, with one set stored', async () => {
    await refusedBulkCopy();
    await app.mend();
    await app.noDialog();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('closes a dialog opened since over the same rows when it lands', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.pickSavings();
    await app.mend();
    await app.noDialog();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('leaves a dialog open that shows a row it did not copy, with Copy on again', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.select('Three');
    await app.pickSavings();
    expectHeld();
    await app.mend();
    expectFree();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('leaves a dialog for other rows open and on', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.select('One', 'Two', 'Three');
    await app.pickSavings();
    expectFree();
    await app.mend();
    expectFree();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('keeps Copy off in the same dialog and says why', async () => {
    await refusedBulkCopy();
    expectHeld();
  });

  it('is stored once when the dialog is closed and opened between the presses', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.pickSavings();
    await app.press();
    const line = app.dialog().queryByText(KEPT_LINE);
    await app.mend();
    expect(await app.copies()).toEqual(ONE_SET);
    expect(line).not.toBeNull();
  });

  it('is stored once when the page is left and opened between the presses', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.go('/plan/goals');
    await app.settle();
    await app.go('/entries');
    await app.select('Two', 'Three');
    await app.pickSavings();
    await app.press();
    const line = app.dialog().queryByText(KEPT_LINE);
    await app.mend();
    expect(await app.copies()).toEqual(ONE_SET);
    expect(line).not.toBeNull();
  });

  it('holds only its own rows', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.select('One', 'Two', 'Three');
    await app.pickSavings();
    expectFree();
    await app.press();
    await app.mend();
    expect(await app.copies()).toEqual(['One', 'Three', 'Two']);
  });

  it('frees its rows when it lands after the page was left', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.go('/plan/goals');
    await app.mend();
    await app.go('/entries');
    await app.settle();
    await app.select('One');
    await app.pickSavings();
    expectFree();
  });

  it('frees its rows when it is given up', async () => {
    await refusedBulkCopy();
    app.stop();
    await waitFor(() => {
      expect(app.button()).toBeEnabled();
    });
    await app.settle();
    expectFree();
  });
});

describe('A copy of one Entry and a copy of the selected rows', () => {
  it('stores the row once when the Entry is copied after the rows', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.user.click(screen.getByRole('button', { name: 'Clear' }));
    await app.edit('One');
    await app.pickSavings();
    await app.press();
    await app.mend();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('stores the row once when the rows are copied after the Entry', async () => {
    await refusedEntryCopy();
    await app.select(...ONE_SET);
    await app.pickSavings();
    await app.press();
    await app.mend();
    expect(await app.copies()).toEqual(['One']);
  });

  it('says why Copy is off in the editor', async () => {
    await refusedEntryCopy();
    await app.edit('One');
    await app.pickSavings();
    expectHeld();
  });
});

const TWO_TO_SAVINGS = 'Copied 2 to Savings. The originals stay in the closed account.';
const NOT_CLOSED = '1 entry not on a closed account skipped.';

/** The titles of the rows that are selected now. */
const selected = () =>
  screen
    .queryAllByRole<HTMLInputElement>('checkbox', { name: /^Select /, checked: true, hidden: true })
    .map((box) => box.getAttribute('aria-label')?.replace('Select ', ''))
    .sort();

describe('A copy of the selected rows that lands late', () => {
  it('says once what was stored and skipped, and clears the selection', async () => {
    await app.select(...ONE_SET, 'Other');
    await app.pickSavings();
    app.refuse();
    await app.press();
    expect(screen.queryByText(/^Copied/)).toBeNull();
    expect(selected()).toHaveLength(3);
    await app.mend();
    expect(screen.getAllByText(/^Copied/)).toHaveLength(1);
    expect(screen.getByText(`${TWO_TO_SAVINGS} ${NOT_CLOSED}`)).toBeVisible();
    expect(selected()).toEqual([]);
  });

  it('counts what was stored, not what the dialog showed', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    await app.meanwhile([
      { sql: "UPDATE entries SET account_id = 'sav', title = 'Moved' WHERE id = 'e2'" },
    ]);
    app.refuse();
    await app.press();
    await app.mend();
    expect(await screen.findByText(/^Copied 1 to Savings\./)).toHaveTextContent(NOT_CLOSED);
    expect(await app.copies()).toEqual(['Moved', 'One']);
  });

  it('clears the selection when the dialog was closed meanwhile', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.mend();
    expect(screen.getByText(TWO_TO_SAVINGS)).toBeVisible();
    expect(selected()).toEqual([]);
  });

  it('leaves another selection made meanwhile', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.select('Two', 'Three');
    await app.mend();
    expect(screen.getByText(TWO_TO_SAVINGS)).toBeVisible();
    expect(selected()).toEqual(['One', 'Three']);
  });

  it('says so after the page was left', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.go('/plan/goals');
    await app.settle();
    await app.mend();
    expect(screen.getAllByText(TWO_TO_SAVINGS)).toHaveLength(1);
  });

  it('names its own Account when two copies wait', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.user.click(screen.getByRole('button', { name: 'Clear' }));
    await app.select('Three');
    // The Default Account, Cash, is picked already.
    await app.user.click(await screen.findByRole('button', { name: 'Copy to account…' }));
    await screen.findByRole('dialog', { name: 'Copy to account' });
    await app.press();
    expect(app.unsaved()).toBe(2);
    await app.mend();
    expect(screen.getAllByText(/^Copied/)).toHaveLength(2);
    expect(screen.getByText(TWO_TO_SAVINGS)).toBeInTheDocument();
    expect(screen.getByText(/^Copied 1 to Cash\./)).toBeInTheDocument();
    expect(await app.copies()).toEqual(ONE_SET);
    expect(selected()).toEqual([]);
  });

  it('is undone from its toast, and nothing else is', async () => {
    // A copy of One made before, which must stay.
    await app.select('One');
    await app.pickSavings();
    await app.press();
    await app.noDialog();
    await waitFor(() => {
      expect(selected()).toEqual([]);
    });
    const before = await app.query("SELECT id FROM entries WHERE account_id = 'sav'");
    await refusedBulkCopy();
    await app.mend();
    expect(await app.copies()).toEqual(['One', 'One', 'Two']);
    const toast = screen.getByText(/^Copied 2 to Savings\./).closest('li');
    if (toast === null) throw new Error('no toast');
    await app.user.click(within(toast).getByRole('button', { name: 'Undo' }));
    await app.settle();
    expect(await app.query("SELECT id FROM entries WHERE account_id = 'sav'")).toEqual(before);
  });

  it('is undone from its toast after the page was left', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.go('/plan/goals');
    await app.settle();
    await app.mend();
    expect(await app.copies()).toEqual(ONE_SET);
    const toast = screen.getByText(TWO_TO_SAVINGS).closest('li');
    if (toast === null) throw new Error('no toast');
    await app.user.click(within(toast).getByRole('button', { name: 'Undo' }));
    await app.settle();
    expect(await app.copies()).toEqual([]);
    expect(screen.queryByText("Couldn't undo. Some entries changed since.")).toBeNull();
  });

  it('lands with a copy of other rows still on its first try, each stored and told once', async () => {
    await refusedBulkCopy();
    await app.cancel();
    await app.user.click(screen.getByRole('button', { name: 'Clear' }));
    await app.select('Three');
    await app.pickSavings();
    // Storage works again but is slow: pressing Copy tries what waited first, then this one.
    const land = app.hold();
    await app.press();
    expect(app.button()).toBeDisabled();
    land();
    await app.settle();
    await app.noDialog();
    expect(await app.copies()).toEqual(['One', 'Three', 'Two']);
    expect(screen.getAllByText(/^Copied/)).toHaveLength(2);
    expect(selected()).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('says nothing and keeps the selection when it is given up', async () => {
    await refusedBulkCopy();
    await app.cancel();
    app.stop();
    await app.settle();
    expect(screen.queryByText(/^Copied/)).toBeNull();
    expect(selected()).toEqual(ONE_SET);
    expect(await app.copies()).toEqual([]);
  });
});

describe('A copy that is stored', () => {
  it('says so once when storage takes it at the first try', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    await app.press();
    await app.noDialog();
    expect(screen.getAllByText(/^Copied/)).toHaveLength(1);
    expect(screen.getByText(TWO_TO_SAVINGS)).toBeVisible();
    expect(selected()).toEqual([]);
  });

  it('can be made again', async () => {
    for (let turn = 0; turn < 2; turn += 1) {
      await app.select(...ONE_SET);
      await app.pickSavings();
      expectFree();
      await app.press();
      await app.noDialog();
    }
    expect(await app.copies()).toEqual(['One', 'One', 'Two', 'Two']);
  });

  it('holds its rows while slow storage has not answered, also on a page opened again', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    const land = app.hold();
    await app.press();
    await app.press();
    await app.go('/plan/goals');
    await app.go('/entries');
    await app.select(...ONE_SET);
    await app.pickSavings();
    await app.press();
    land();
    await app.settle();
    await app.noDialog();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  it('leaves a dialog open on a page opened again that shows a row it did not copy', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    const land = app.hold();
    await app.press();
    await app.go('/plan/goals');
    await app.go('/entries');
    await app.select(...ONE_SET, 'Three');
    await app.pickSavings();
    expect(app.button()).toBeDisabled();
    land();
    await app.settle();
    expectFree();
    expect(await app.copies()).toEqual(ONE_SET);
  });
});

describe('A copy whose save cannot even start', () => {
  it('frees its rows at once', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    app.failNext(1, 'FROM accounts');
    await app.press();
    expect(await screen.findByText('Could not copy the selected entries.')).toBeVisible();
    expectFree();
    await app.press();
    await app.noDialog();
    expect(await app.copies()).toEqual(ONE_SET);
  });
});

describe('A copy that is stored, with its answer lost', () => {
  it('is stored once when Copy is pressed again', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    app.loseAnswer();
    await app.press();
    await app.press();
    await app.retry();
    expect(await app.copies()).toEqual(ONE_SET);
  });

  // Known limit: its retry never settles, so its own rows stay held until the app is loaded again.
  it('leaves other rows free to copy', async () => {
    await app.select(...ONE_SET);
    await app.pickSavings();
    app.loseAnswer();
    await app.press();
    await app.retry();
    expect(app.unsaved()).toBe(1);
    expectHeld();
    await app.cancel();
    await app.user.click(screen.getByRole('button', { name: 'Clear' }));
    await app.select('Three');
    await app.pickSavings();
    expectFree();
    await app.press();
    await app.noDialog();
    expect(await app.copies()).toEqual(['One', 'Three', 'Two']);
  });
});
