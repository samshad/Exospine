/** "Make it a tax payment" (#706) with a Goal picked in the form and not saved (#700). */
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
import { screen, within } from '@testing-library/react';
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

const PICKED = 'Taking out of: Holiday';

let opened: ConvertApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const stored = async (app: ConvertApp) =>
  (
    await app.query<{ kind: string; goal_id: string | null; tax_filing_id: string | null }>(
      "SELECT kind, goal_id, tax_filing_id FROM entries WHERE id = 'exp'",
      [],
    )
  )[0];

/** The saved expense, with the Goal picked in its form, and the button pressed. */
async function pickAndPress() {
  const app = await openConvert(expense(), {
    seed: [goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' }))],
  });
  opened = app;
  await app.user.click(await within(top()).findByRole('combobox', { name: 'Goal' }));
  await app.user.click(await screen.findByRole('option', { name: 'Holiday' }));
  expect(within(top()).getByText(PICKED)).toBeVisible();
  await app.press(BUTTON);
  return app;
}

/** Then Discard, which opens the window. */
async function pickAndDiscard() {
  const app = await pickAndPress();
  await app.press('Discard and continue');
  expect(within(top()).getByRole('radio', { name: /Q3 2026/ })).toBeChecked();
  return app;
}

describe('a Goal picked and not saved, then "Make it a tax payment" (#700, #706)', () => {
  it('asks "Discard changes?" before the window opens', async () => {
    const app = await pickAndPress();
    expect(screen.getByText('Discard changes?')).toBeVisible();
    expect(screen.queryByRole('radio', { name: /Q3 2026/ })).toBeNull();
    expect(await stored(app)).toMatchObject({ kind: 'standard', goal_id: null });
  });

  it('stores a tax payment without a Goal after Discard', async () => {
    const app = await pickAndDiscard();
    await app.press('Save');
    await closed();
    expect(await screen.findByText(MADE)).toBeVisible();
    expect(await stored(app)).toEqual({
      kind: 'tax-settlement',
      goal_id: null,
      tax_filing_id: 'q3',
    });
  });

  it.each([
    ['the period is gone', "DELETE FROM tax_filings WHERE id = 'q3'", FAILED],
    [
      'the entry changed since',
      "UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'exp'",
      CHANGED,
    ],
  ])('still holds the picked Goal when the write fails: %s', async (_name, sql, told) => {
    const app = await pickAndDiscard();
    await app.meanwhile([{ sql, params: [] }]);
    await app.press('Save');
    expect(await screen.findByText(told)).toBeVisible();
    await app.press('Cancel');
    expect(within(top()).getByText(PICKED)).toBeVisible();
    expect(await stored(app)).toMatchObject({ kind: 'standard', goal_id: null });
  });

  it('still holds the picked Goal behind the window while storage refuses the write', async () => {
    const app = await pickAndDiscard();
    app.refuse();
    await app.press('Save');
    await within(top()).findByText(KEPT_LINE);
    const [form] = screen.getAllByRole('dialog', { hidden: true });
    expect(form).toHaveTextContent(PICKED);
    expect(await stored(app)).toMatchObject({ kind: 'standard', goal_id: null });
  });
});
