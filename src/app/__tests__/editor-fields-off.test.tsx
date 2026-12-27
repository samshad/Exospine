import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  amountField,
  button,
  deleteAccounts,
  inEditor,
  type KeptApp,
  newEntry,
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

const submitForm = () => {
  const form = screen.getByRole('dialog', { name: /entry$/ }).querySelector('form');
  if (form === null) throw new Error('No form.');
  fireEvent.submit(form);
};

describe.each([
  ['Entry', newEntry, [1000]],
  ['Transfer', newTransfer, [1000, 1000]],
] as const)('A new %s whose normal save is on its way', (_name, start, stored) => {
  const open = async () => {
    const app = await start();
    opened = app;
    return app;
  };

  it('has its fields off, and says nothing of a failure', async () => {
    const app = await open();
    const release = app.hold();
    await press(app);
    expect(amountField()).toBeDisabled();
    expect(button('Save')).toBeDisabled();
    await app.user.type(amountField(), '99');
    expect(amountField()).toHaveValue('10');
    expect(inEditor().queryByText(KEPT_LINE)).toBeNull();
    release();
    await app.settle();
    expect(await outcome(app)).toEqual({
      form: 'closed',
      stored: [...stored],
      unsaved: 0,
      nextStart: '0',
    });
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });

  it('"Save & add another" gives the empty amount the focus', async () => {
    const app = await open();
    await press(app, 'Save & add another');
    expect(amountField()).toHaveValue('');
    expect(amountField()).toBeEnabled();
    expect(amountField()).toHaveFocus();
  });

  it('a failed check gives the failed field the focus', async () => {
    const app = await open();
    await app.user.clear(amountField());
    await press(app);
    expect(amountField()).toHaveFocus();
    expect(amountField()).toBeEnabled();
  });

  it('refused at the press: on again, with the focus where it was', async () => {
    const app = await open();
    await deleteAccounts(app);
    await press(app);
    expect(inEditor().getByRole('alert')).toBeVisible();
    expect(amountField()).toBeEnabled();
    expect(amountField()).toHaveValue('10');
    expect(button('Save')).toHaveFocus();
  });
});

describe('A list that was open before the save cannot change the form', () => {
  it.each([
    ['Entry', 'Account', newEntry],
    ['Transfer', 'To', newTransfer],
  ] as const)('%s: %s', async (_name, field, start) => {
    const app = await start();
    opened = app;
    const list = () => inEditor().getByRole('combobox', { name: field, hidden: true });
    if (field === 'To') await pickTo(app);
    const before = list().textContent;
    await app.user.click(list());
    const other = (await screen.findAllByRole('option')).find(
      (option) => !option.textContent.includes(before) && !option.matches('[data-disabled]'),
    );
    if (other === undefined) throw new Error('No other choice.');
    const release = app.hold();
    submitForm();
    await app.settle();
    await app.user.click(other);
    await app.settle();
    expect(list()).toHaveTextContent(before);
    release();
    await app.settle();
    expect(queryEditor()).toBeNull();
  });
});

it('A stored Entry: its edit is on its way with the fields off', async () => {
  const app = await openEditor('/entries/old');
  opened = app;
  await typeAmount(app, '20');
  const release = app.hold();
  await press(app);
  expect(amountField()).toBeDisabled();
  for (const name of ['Duplicate', 'Delete']) expect(button(name)).toBeDisabled();
  release();
  await app.settle();
  expect(await app.query("SELECT amount FROM entries WHERE id = 'old'")).toEqual([
    { amount: 2000 },
  ]);
});
