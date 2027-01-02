import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_GONE } from './helpers/deleted-account';
import { KEPT_LINE } from './helpers/kept-app';
import {
  amountField,
  button,
  deleteAccounts,
  inEditor,
  type KeptApp,
  newEntry,
  newGoalAmount,
  newTransfer,
  outcome,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const question = () => screen.queryByRole('dialog', { name: 'Discard changes?' });

const WAYS: Record<string, (app: KeptApp) => Promise<unknown>> = {
  Cancel: ({ user }) => user.click(button('Cancel')),
  Escape: ({ user }) => user.keyboard('{Escape}'),
  'the corner button': ({ user }) => user.click(button('Close editor')),
  Back: ({ go }) => go(-1),
  'another page': ({ go }) => go('/settings'),
};

describe.each([
  ['Entry', newEntry, [1000]],
  ['Transfer', newTransfer, [1000, 1000]],
  ['Goal amount', newGoalAmount, [1000]],
] as const)('Leaving a new %s', (_name, start, stored) => {
  const open = async () => {
    const app = await start('/entries');
    opened = app;
    return app;
  };

  it.each(Object.entries(WAYS))(
    'by %s while its save is kept asks nothing; the save goes on and says so',
    async (_way, leave) => {
      const app = await open();
      app.refuse();
      await press(app);
      await leave(app);
      await app.settle();
      expect(question()).toBeNull();
      expect(queryEditor()).toBeNull();
      expect(screen.queryByText(SAVED_TEXT)).toBeNull();

      await app.mend();
      await app.retry();
      expect(await outcome(app)).toEqual({
        form: 'closed',
        stored: [...stored],
        unsaved: 0,
        nextStart: '0',
      });
      expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
    },
  );

  it('with no kept save still asks', async () => {
    const app = await open();
    await app.user.click(button('Cancel'));
    await app.settle();
    expect(question()).toBeVisible();
  });

  it('refused after it was closed: only the lasting message says why', async () => {
    const app = await open();
    app.refuse();
    await press(app);
    await app.user.click(button('Cancel'));
    await app.settle();
    await deleteAccounts(app);
    await app.mend();
    expect(await screen.findAllByText(new RegExp(ACCOUNT_GONE))).toHaveLength(1);
    expect(screen.queryByText("Couldn't save.")).toBeNull();
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    expect((await outcome(app)).stored).toEqual([]);
  });

  it('refused while it is open: all is on again with what was typed, and it asks again', async () => {
    const app = await open();
    app.refuse();
    await press(app);
    await deleteAccounts(app);
    await app.mend();
    expect(inEditor().getByText("Couldn't save.")).toHaveAttribute('role', 'alert');
    expect(await screen.findAllByText(new RegExp(ACCOUNT_GONE))).toHaveLength(1);
    expect(amountField()).toBeEnabled();
    expect(amountField()).toHaveValue('10');
    expect(button('Save')).toBeEnabled();
    expect(button('Save')).toHaveFocus();
    expect(inEditor().queryByText(KEPT_LINE)).toBeNull();
    await app.user.click(button('Cancel'));
    await app.settle();
    expect(question()).toBeVisible();
  });

  it('asked while the first try was still on its way: the question goes and the editor closes', async () => {
    const app = await open();
    const release = app.holdThenFail();
    await app.user.click(button('Save'));
    await app.go(-1);
    expect(question()).toBeVisible();
    release();
    await app.settle();
    expect(question()).toBeNull();
    expect(queryEditor()).toBeNull();
    await app.mend();
    expect((await outcome(app)).stored).toEqual([...stored]);
  });
});

describe('The focus', () => {
  it.each([
    ['Save', ({ user }: KeptApp) => user.click(button('Save'))],
    ['Enter in the amount', ({ user }: KeptApp) => user.type(amountField(), '{Enter}')],
  ])('stays in the editor, on the line that says why, after %s', async (_name, save) => {
    const app = await newEntry();
    opened = app;
    const emptyBefore = inEditor()
      .getAllByRole('status', { hidden: true })
      .filter((status) => status.textContent === '');
    app.refuse();
    await save(app);
    await app.settle();
    // The line stood there empty before, so a screen reader reads out its text. The search of the
    // Category picker has an empty line of its own (#967, R8).
    const line = emptyBefore.find((status) => status.textContent !== '');
    expect(line).toHaveTextContent(KEPT_LINE);
    expect(line).toHaveFocus();
    await app.user.tab();
    expect(button('Cancel')).toHaveFocus();
  });
});

it('Working storage: one Save reads and writes as often as before #663', async () => {
  const app = await newEntry();
  opened = app;
  await typeAmount(app, '12');
  const calls = app.countCalls();
  await press(app);
  // One read more than then: the Entries list, which mounts again when the editor closes, asks for
  // the Main Currency, to put it first in its day headings and summary (#700).
  // Two more are the counted-balance strip's (#702): the stored watch and the figures.
  // One more is the Entry editor's: the financed starts, read again after a save (#710).
  // And one is the use of the Categories, counted again after a save (#978).
  expect(calls()).toEqual({ reads: 26, writes: 1 });
  expect(within(document.body).queryByText(KEPT_LINE)).toBeNull();
});
