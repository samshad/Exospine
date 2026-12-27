import { resolvedText } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  button,
  type KeptApp,
  openEditor,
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

/** The monthly Entry `rep` and the occurrences made after it. */
const series = (app: KeptApp) =>
  app.query("SELECT amount, status FROM entries WHERE series_id = 's1' ORDER BY status");

const PAID = [
  { amount: 500, status: 'posted' },
  { amount: 500, status: 'scheduled' },
];

async function open() {
  const app = await openEditor('/entries/rep');
  opened = app;
  return app;
}

/** Presses `name` when it can be pressed: once the lock is there, it cannot. */
async function pressIfOn(app: KeptApp, name: string) {
  if (queryEditor() !== null && !button(name).matches(':disabled')) await press(app, name);
}

describe('Mark paid in the editor whose write is kept', () => {
  it.each([
    ['nothing more', []],
    ['Mark paid again', ['Mark paid']],
    ['Save', ['Save']],
    ['Skip', ['Skip']],
  ])('then %s: paid once, one next occurrence, nothing unsaved', async (_name, after) => {
    const app = await open();
    app.refuse();
    await press(app, 'Mark paid');
    for (const name of after) await pressIfOn(app, name);
    await app.mend();
    await app.retry();
    expect(await series(app)).toEqual(PAID);
    expect(app.unsaved()).toBe(0);
    expect(app.unsavedAtNextStart()).toBe('0');
    expect(queryEditor()).toBeNull();
    expect(screen.getAllByText(resolvedText('pay', 'outflow'))).toHaveLength(1);
  });

  it('then another amount and Save: the payment is not undone', async () => {
    const app = await open();
    app.refuse();
    await press(app, 'Mark paid');
    if (!button('Save').matches(':disabled')) {
      await typeAmount(app, '20');
      await press(app);
    }
    await app.mend();
    await app.retry();
    expect(await series(app)).toEqual(PAID);
    expect(app.unsaved()).toBe(0);
  });
});
