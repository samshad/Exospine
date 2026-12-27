import { dropDisabledFocus } from '@/test/drop-disabled-focus';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';

/** Opens the page with the focus on the chosen part of "Percentage precision". */
async function openPrecision() {
  dropDisabledFocus();
  const app = await openKeptApp('/settings/formatting', []);
  const group = await screen.findByRole('radiogroup', { name: 'Percentage precision' });
  const part = (name: string) => within(group).getByRole('radio', { name });
  await waitFor(() => {
    expect(part('0 decimals')).toBeChecked();
  });
  part('0 decimals').focus();
  const saving = () =>
    waitFor(() => {
      expect(part('0 decimals').matches(':disabled, [aria-disabled="true"]')).toBe(true);
    });
  const saved = () =>
    waitFor(() => {
      expect(part('0 decimals').matches(':disabled, [aria-disabled="true"]')).toBe(false);
    });
  return { ...app, user: userEvent.setup(), part, saving, saved };
}

describe('a switch of Settings > Formatting', () => {
  it('keeps the focus while an arrow key is saved, and after it', async () => {
    const { user, hold, part, saving, saved } = await openPrecision();
    const save = hold();
    await user.keyboard('{ArrowRight}');
    await saving();
    expect(part('1 decimal')).toHaveFocus();
    save();
    await saved();
    expect(part('1 decimal')).toBeChecked();
    expect(part('1 decimal')).toHaveFocus();
  });

  it.each([
    ['an arrow', '{ArrowRight}', '2 decimals'],
    ['Home', '{Home}', '0 decimals'],
    ['End', '{End}', '2 decimals'],
    ['a click', null, '2 decimals'],
  ])('takes %s only after the save', async (_, key, target) => {
    const { user, hold, part, saving, saved } = await openPrecision();
    const press = () => (key === null ? user.click(part(target)) : user.keyboard(key));
    const save = hold();
    await user.keyboard('{ArrowRight}');
    await saving();
    await press();
    if (key !== null) expect(part('1 decimal')).toHaveFocus();
    save();
    await saved();
    expect(part('1 decimal')).toBeChecked();
    await press();
    await waitFor(() => {
      expect(part(target)).toBeChecked();
    });
    expect(part(target)).toHaveFocus();
  });

  it('keeps the focus and shows the old choice after a save that fails', async () => {
    const { user, refuse, part, saved } = await openPrecision();
    refuse();
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    await saved();
    expect(part('1 decimal')).toHaveFocus();
    expect(part('0 decimals')).toBeChecked();
  });
});

describe.each([
  ['the Short numbers switch', 'switch', 'Short numbers', 'aria-checked', 'Short numbers', 'false'],
  ['a number format button', 'button', '1.234,56', 'aria-pressed', '1 234,56', 'true'],
] as const)('%s', (_, role, name, state, next, nextState) => {
  async function openControl() {
    dropDisabledFocus();
    const app = await openKeptApp('/settings/formatting', []);
    const control = await screen.findByRole(role, { name });
    const other = screen.getByRole(role, { name: next });
    expect(control).toHaveAttribute(state, 'false');
    control.focus();
    const off = (is: boolean) =>
      waitFor(() => {
        expect(control.matches(':disabled, [aria-disabled="true"]')).toBe(is);
      });
    return { ...app, user: userEvent.setup(), control, other, off };
  }

  it('keeps the focus while it is saved, and takes the next press only after that', async () => {
    const { user, hold, control, other, off } = await openControl();
    const save = hold();
    await user.keyboard(' ');
    await off(true);
    expect(control).toHaveFocus();
    await user.keyboard(' ');
    await user.click(other);
    control.focus();
    save();
    await off(false);
    expect(control).toHaveAttribute(state, 'true');
    expect(control).toHaveFocus();
    other.focus();
    await user.keyboard(' ');
    await waitFor(() => {
      expect(other).toHaveAttribute(state, nextState);
    });
  });

  it('keeps the focus, shows the old choice and says so after a save that fails', async () => {
    const { user, refuse, control, off } = await openControl();
    refuse();
    await user.keyboard(' ');
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    await off(false);
    expect(control).toHaveFocus();
    expect(control).toHaveAttribute(state, 'false');
  });
});

it('opens no Custom dialog during a save, and opens it after', async () => {
  const { user, hold, saving, saved } = await openPrecision();
  const custom = screen.getByRole('button', { name: 'Custom…' });
  const save = hold();
  await user.keyboard('{ArrowRight}');
  await saving();
  await user.click(custom);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  save();
  await saved();
  await user.click(custom);
  expect(await screen.findByRole('dialog', { name: 'Custom number format' })).toBeVisible();
});
