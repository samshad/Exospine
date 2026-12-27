/**
 * "Make it a tax payment" (#706): from the press of Save until it has failed or the editor closes,
 * the Entry form behind the window and the window look as they did at the press.
 */
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import { BUTTON, closed, type ConvertApp, expense, openConvert, top } from './helpers/tax-convert';

let opened: ConvertApp | undefined;
let release: (() => void) | undefined;
beforeEach(startClock);
afterEach(() => {
  release?.();
  release = undefined;
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** The Entry form behind the window: hidden from a screen reader, and under its backdrop. */
function form() {
  const [editor] = screen.getAllByRole('dialog', { hidden: true });
  const text = editor?.textContent ?? '';
  return {
    words: ['Edit entry', 'Expense', 'Transfer', 'Tax', 'Schedule', 'Food', 'Copy'].filter((word) =>
      text.includes(word),
    ),
    values: [...(editor?.querySelectorAll('input, textarea') ?? [])].map(
      (field) => (field as HTMLInputElement).value,
    ),
  };
}

/** The window's lines about what is paid and left. */
const sums = () => top().textContent.match(/(Paid \$[\d.,]+ CAD|\$[\d.,]+ CAD left)/g);

async function pressed() {
  const app = await openConvert(expense());
  opened = app;
  await app.press(BUTTON);
  const before = { form: form(), sums: sums() };
  expect(before.form.words).toEqual(
    expect.arrayContaining(['Transfer', 'Tax', 'Schedule', 'Food']),
  );
  expect(before.sums).toEqual(['$120.00 CAD left']);
  return { app, before };
}

describe('the screen while a tax payment is being made (#706)', () => {
  it('stays as pressed while the stored change is not yet answered', async () => {
    const { app, before } = await pressed();
    release = app.holdAnswer();
    await app.press('Save');
    await app.lookAgain();
    expect(await app.kind()).toBe('tax-settlement');
    expect(form()).toEqual(before.form);
    expect(sums()).toEqual(before.sums);
  });

  it('stays as pressed when the answer is lost', async () => {
    const { app, before } = await pressed();
    app.loseAnswer();
    await app.press('Save');
    await app.lookAgain();
    expect(await app.kind()).toBe('tax-settlement');
    expect(form()).toEqual(before.form);
    expect(sums()).toEqual(before.sums);
  });

  it('never shows the stored payment on the way to closing after a lost answer', async () => {
    const { app, before } = await pressed();
    const seen = new Set<string>();
    const watcher = new MutationObserver(() => {
      if (screen.queryAllByRole('dialog').length > 0)
        seen.add(JSON.stringify({ form: form(), sums: sums() }));
    });
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
    app.loseAnswer();
    await app.press('Save');
    await app.retry();
    await closed();
    watcher.disconnect();
    expect([...seen]).toEqual([JSON.stringify(before)]);
  });

  it('follows the stored row again after a real failure', async () => {
    const { app } = await pressed();
    await app.meanwhile([
      {
        sql: "UPDATE entries SET title = 'Changed elsewhere', updated_at = updated_at + 1 WHERE id = 'exp'",
        params: [],
      },
    ]);
    await app.press('Save');
    await app.lookAgain();
    expect(form().values).toContain('Changed elsewhere');
    await app.press('Cancel');
    await tapTransfer(app);
    expect(transferForm()).not.toBeNull();
  });

  it('opens no transfer form from the tab once the payment is stored', async () => {
    const { app } = await pressed();
    app.loseAnswer();
    await app.press('Save');
    await app.lookAgain();
    const stored = await app.row();
    await tapTransfer(app);
    expect(transferForm()).toBeNull();
    expect(await app.row()).toEqual(stored);
    expect(await app.query('SELECT id FROM entries', [])).toHaveLength(1);
  });
});

/** Enter on the tab: it may lie under the window, where no pointer reaches it. */
async function tapTransfer(app: ConvertApp) {
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Transfer', hidden: true }), { key: 'Enter' });
  await app.settle();
}

/** The Transfer form's own field. */
const transferForm = () => screen.queryByRole('combobox', { name: 'From', hidden: true });
