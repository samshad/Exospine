/** "Make it a tax payment" (#706) over storage that refuses, loses the answer or cannot be read. */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';
import {
  BUTTON,
  CHANGED,
  closed,
  type ConvertApp,
  expense,
  FAILED,
  MADE,
  openConvert,
  top,
} from './helpers/tax-convert';

const ENTRY_READ = 'FROM entries WHERE id = ?';

let opened: ConvertApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

async function open() {
  opened = await openConvert(expense());
  return opened;
}

/** Save, refused by the storage: the window waits. */
async function waiting() {
  const app = await open();
  await app.press(BUTTON);
  app.refuse();
  await app.press('Save');
  await within(top()).findByText(KEPT_LINE);
  return app;
}

describe('a save that is kept (#706)', () => {
  it('locks the window and, when storage works again, stores it once', async () => {
    const app = await waiting();
    expect(within(top()).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(within(top()).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(await app.kind()).toBe('standard');
    await app.mend();
    await closed();
    expect(await screen.findByText(MADE)).toBeVisible();
    expect(await app.kind()).toBe('tax-settlement');
  });

  it('changes nothing the second time when the answer was lost', async () => {
    const app = await open();
    await app.press(BUTTON);
    app.loseAnswer();
    await app.press('Save');
    const stamp = (await app.row())?.updated_at;
    await app.retry();
    await closed();
    expect(await screen.findByText(MADE)).toBeVisible();
    expect((await app.row())?.updated_at).toBe(stamp);
  });

  it('says it could not be checked, and offers no Undo', async () => {
    const app = await open();
    await app.press(BUTTON);
    // The plan reads the row twice (itself and what it names); the three after are the check.
    app.failNext(3, ENTRY_READ, 2);
    await app.press('Save');
    // The three tries of the check take 1.5 s; only the date is faked here.
    await act(() => new Promise<void>((done) => setTimeout(done, 1600)));
    await closed();
    expect(await screen.findByText(/this was saved\. Look at this page/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByText(MADE)).toBeNull();
    expect(await app.kind()).toBe('tax-settlement');
  });

  it.each([
    ['deleted', "DELETE FROM entries WHERE id = 'exp'", undefined],
    [
      'moved by a Merge of its Account',
      "UPDATE entries SET account_id = 'sav', updated_at = updated_at + 1 WHERE id = 'exp'",
      'standard',
    ],
  ])('writes nothing over a row %s while it waits', async (_name, sql, kind) => {
    const app = await waiting();
    await app.meanwhile([{ sql, params: [] }]);
    await app.mend();
    expect(await screen.findByText(CHANGED)).toBeVisible();
    expect(screen.queryByText(MADE)).toBeNull();
    expect(await app.kind()).toBe(kind);
  });

  it('keeps the link to a period unmarked while it waits', async () => {
    const app = await waiting();
    await app.meanwhile([{ sql: "DELETE FROM tax_filings WHERE id = 'q3'", params: [] }]);
    await app.mend();
    expect(await screen.findByText(MADE)).toBeVisible();
    expect(await app.row()).toMatchObject({ kind: 'tax-settlement', tax_filing_id: 'q3' });
  });

  it('is written once when the window is left and the Entry opened again', async () => {
    const app = await waiting();
    await app.press('Cancel');
    await closed();
    await app.go('/entries/exp');
    await screen.findByRole('dialog');
    await app.settle();
    expect(within(top()).getByRole('button', { name: BUTTON })).toBeDisabled();
    app.work();
    const calls = app.countCalls();
    await app.retry();
    expect(calls().writes).toBe(2);
    expect(await app.kind()).toBe('tax-settlement');
  });

  it('is dropped, with its old row, after "Use here" in another tab', async () => {
    const app = await waiting();
    app.stop();
    app.work();
    await app.settle();
    expect(await app.kind()).toBe('standard');
    expect(app.unsavedAtNextStart()).not.toBeNull();
  });
});

describe('the press itself (#706)', () => {
  it('writes once when Save is pressed twice', async () => {
    const app = await open();
    await app.press(BUTTON);
    const release = app.hold();
    await app.user.dblClick(within(top()).getByRole('button', { name: 'Save' }));
    await app.settle();
    expect(within(top()).getByRole('button', { name: 'Save' })).toBeDisabled();
    release();
    await app.settle();
    const rows = await app.query<{ n: number }>(
      "SELECT count(*) AS n FROM entries WHERE kind = 'tax-settlement'",
      [],
    );
    expect(rows[0]?.n).toBe(1);
    expect(screen.getAllByText(MADE)).toHaveLength(1);
  });

  it('says that nothing was changed when the period is gone', async () => {
    const app = await open();
    await app.press(BUTTON);
    await app.meanwhile([{ sql: "DELETE FROM tax_filings WHERE id = 'q3'", params: [] }]);
    await app.press('Save');
    expect(await screen.findByText(FAILED)).toBeVisible();
    expect(screen.queryByText(CHANGED)).toBeNull();
    expect(await app.kind()).toBe('standard');
  });
});
