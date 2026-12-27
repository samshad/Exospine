import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  newEntry,
  newGoalAmount,
  newTransfer,
  openEditor,
  outcome,
  pickTo,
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

const DONE = { form: 'closed', unsaved: 0, nextStart: '0' };
const ADD_ANOTHER = 'Save & add another';

/** Nothing can be typed or saved, only Cancel is on, and a status line says why. */
function expectLocked() {
  expect(amountField()).toBeDisabled();
  expect(button('Save')).toBeDisabled();
  expect(button('Cancel')).toBeEnabled();
  expect(inEditor().getByText(KEPT_LINE).closest('[role="status"]')).toBeVisible();
}

describe.each([
  ['Entry', newEntry, [1000], 'Groceries'],
  ['Transfer', newTransfer, [1000, 1000], null],
  ['Goal amount', newGoalAmount, [1000], 'Side income'],
] as const)('A new %s whose save is kept', (_name, start, stored, category) => {
  const saved = { ...DONE, stored: [...stored] };
  const open = async () => {
    const app = await start();
    opened = app;
    return app;
  };

  it('control: with working storage, Save closes with its toast', async () => {
    const app = await open();
    await press(app);
    expect(await outcome(app)).toEqual(saved);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });

  it('is locked while it waits, then closes with the same toast', async () => {
    const app = await open();
    app.refuse();
    await press(app);
    expectLocked();
    expect(button(ADD_ANOTHER)).toBeDisabled();
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();

    await app.mend();
    await app.retry();
    expect(await outcome(app)).toEqual(saved);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  });

  it('takes no second Save and no other amount while it waits', async () => {
    const app = await open();
    app.refuse();
    await press(app);
    await app.user.type(amountField(), '20');
    await press(app);
    await app.user.keyboard('{Enter}');
    expect(amountField()).toHaveValue('10');
    await app.mend();
    await app.retry();
    expect(await outcome(app)).toEqual(saved);
  });

  it('after "Save & add another" gives a fresh form, and the next one is stored beside it', async () => {
    const app = await open();
    app.refuse();
    await press(app, ADD_ANOTHER);
    expectLocked();
    expect(button(ADD_ANOTHER)).toBeDisabled();
    await app.mend();
    expect(await outcome(app)).toEqual({ ...saved, form: '' });
    expect(screen.getAllByText('Entry saved')).toHaveLength(1);
    expect(amountField()).toHaveFocus();

    // The form changed by itself, so presses rest for a moment.
    await new Promise((done) => setTimeout(done, 600));
    await typeAmount(app, '20');
    if (category === null) await pickTo(app);
    else await app.user.click(button(category));
    await press(app);
    expect(await outcome(app)).toEqual({
      ...saved,
      stored: [...stored, ...stored.map(() => 2000)],
    });
  });
});

describe('An edit of a stored Entry whose save is kept', () => {
  it.each([
    ['old', ['Duplicate', 'Delete', 'Save']],
    ['due', ['Mark paid', 'Skip', 'Duplicate', 'Delete', 'Save']],
  ])('%s: every control that writes is off until it lands, then it closes', async (id, off) => {
    const app = await openEditor(`/entries/${id}`);
    opened = app;
    await typeAmount(app, '10');
    for (const name of off) expect(button(name)).toBeEnabled();
    app.refuse();
    await press(app);
    expectLocked();
    for (const name of off) expect(button(name)).toBeDisabled();

    await app.mend();
    await app.retry();
    expect(queryEditor()).toBeNull();
    expect(await app.query(`SELECT amount FROM entries WHERE id = '${id}'`)).toEqual([
      { amount: 1000 },
    ]);
    expect(app.unsaved()).toBe(0);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });
});
