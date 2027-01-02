/** The recurring contribution keeps only the main Category (R12, R18, #987). */
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { type App, choice, onToday, openApp } from './helpers/category-picker';
import {
  dialog,
  expectPicked,
  expectShown,
  keptLine,
  personWith,
  pickFound,
} from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onToday();

const TITLE = 'Recurring contribution';
const SEARCH = { name: 'Search categories' };

async function openContribution() {
  const goal = goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' }));
  const app = openApp('/plan/goals/g1', personWith([goal]));
  await app.user.click(await screen.findByRole('button', { name: TITLE }));
  const form = await dialog(TITLE);
  expect(within(form).queryByRole('searchbox', SEARCH)).toBeNull();
  await app.user.click(await within(form).findByRole('radio', { name: 'Income' }));
  await within(form).findByRole('searchbox', SEARCH);
  return { app, form };
}

const contributions = (app: App) =>
  app.query(
    `SELECT id, status, category_id, subcategory_id, title FROM entries
      WHERE goal_id = 'g1' ORDER BY occurred_on`,
  );

async function saveContribution(app: App, form: HTMLElement) {
  await app.user.type(within(form).getByLabelText('Amount per contribution'), '50');
  await app.user.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Recurring contribution saved')).toBeVisible();
}

/** Both the first contribution and the next one carry the main Category and no Subcategory. */
const both = (category: string) => {
  const row = { category_id: category, subcategory_id: null };
  return [row, row];
};

/** The waiting contribution, opened again in the Entry form. */
async function editWaiting(app: App) {
  const rows = await contributions(app);
  const waiting = rows.find((row) => row.status === 'scheduled');
  app.reload(`/entries/${String(waiting?.id)}`);
  const edit = await dialog('Edit entry');
  await within(edit).findByRole('searchbox', SEARCH);
  return { edit, id: String(waiting?.id) };
}

it('a Subcategory found stores its main Category, shown again after a Reload (R18)', async () => {
  const { app, form } = await openContribution();
  await pickFound(app.user, form, 'Category', 'overtime', 'Overtime, in Salary');
  expectPicked(form, 'Category', 'Salary', 'Overtime');
  await app.user.click(choice(form).button('Rental Income'));
  expect(keptLine(form)).toBeNull();
  await pickFound(app.user, form, 'Category', 'overtime', 'Overtime, in Salary');
  await saveContribution(app, form);
  expect(await contributions(app)).toMatchObject(both('cat-salary'));
  const { edit } = await editWaiting(app);
  expectShown(edit, 'Category', 'Salary');
});

it('"Not sure" reads "use Other Income" and stores that one (R12)', async () => {
  const { app, form } = await openContribution();
  await pickFound(app.user, form, 'Category', 'overtime', 'Not sure, use Other Income');
  expect(choice(form).chosen()).toEqual(['Other Income']);
  await saveContribution(app, form);
  expect(await contributions(app)).toMatchObject(both('cat-other-income'));
});

it('a stored contribution keeps its Category when another field is saved', async () => {
  const { app, form } = await openContribution();
  await pickFound(app.user, form, 'Category', 'overtime', 'Overtime, in Salary');
  await saveContribution(app, form);
  const { edit, id } = await editWaiting(app);
  expectShown(edit, 'Category', 'Salary');
  const title = within(edit).getByLabelText(/^Title/);
  await app.user.clear(title);
  await app.user.type(title, 'Top up');
  await app.user.click(within(edit).getByRole('button', { name: 'Save' }));
  await waitFor(async () => {
    const saved = (await contributions(app)).find((row) => row.id === id);
    expect(saved).toMatchObject({
      title: 'Top up',
      category_id: 'cat-salary',
      subcategory_id: null,
    });
  });
});
