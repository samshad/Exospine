/** A new Entry that was stored while its answer got lost: no other amount can be saved over it (#700). */
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  amountField,
  button,
  type KeptApp,
  newEntry,
  newTransfer,
  outcome,
  press,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

describe.each([
  ['Entry', newEntry, [1000]],
  ['Transfer', newTransfer, [1000, 1000]],
] as const)('A new %s that is stored, with its answer lost', (_name, start, stored) => {
  it('takes no other amount and no second Save, then closes with what it shows', async () => {
    const app = await start();
    opened = app;
    app.loseAnswer();
    await press(app);
    expect(await outcome(app)).toMatchObject({ form: '10', stored: [...stored], unsaved: 1 });
    expect(amountField()).toBeDisabled();
    expect(button('Save')).toBeDisabled();
    await app.user.type(amountField(), '50');
    await press(app);
    expect(amountField()).toHaveValue('10');

    await app.retry();
    expect(await outcome(app)).toMatchObject({ form: 'closed', stored: [...stored], unsaved: 0 });
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });
});
