import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import {
  addButton,
  box,
  listed,
  newRow,
  openSubs,
  OWN_PETS,
  ownRow,
  PATH,
  subBox,
} from './helpers/suggested-page';

/** "Vet" ticked under the own Pets, and Clothing; then another Device deletes Pets. */
async function tickThenDeletePets() {
  const user = userEvent.setup();
  const controlled = controlledStart([...ONBOARDED, ...OWN_PETS]);
  const { router } = renderApp({ path: PATH, start: controlled.start });
  const group = await openSubs(user, await ownRow('Pets'), 'Pets');
  await user.click(subBox(group, 'Vet'));
  await user.click(box('Clothing'));
  expect(addButton()).toHaveTextContent(/^Add 1 category and 7 subcategories$/);

  await act(() =>
    controlled.write([
      { sql: "DELETE FROM categories WHERE id = 'x-pets'" },
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
              VALUES ('m-pets', 'categories', 'x-pets', 5, 5, 5)`,
      },
    ]),
  );
  return { user, router };
}

/** Presses Add, and checks the message and what is stored. */
async function addsOnlyTheRest({ user, router }: Awaited<ReturnType<typeof tickThenDeletePets>>) {
  await user.click(addButton());

  expect(await screen.findByText('Added 1 category and 6 subcategories')).toBeVisible();
  await act(() => router.navigate('/settings/categories'));
  const names = await listed('Expense');
  expect(names).toContain('Clothing');
  expect(names).not.toContain('Pets');
  expect(names).not.toContain('Vet');
}

describe('build plan §8 and R27: another Device deletes a Category under open ticks', () => {
  it('shows Pets as new and unticked once the page reads again, and adds only the rest', async () => {
    const page = await tickThenDeletePets();
    // Coming back to the window reads again what is shown.
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });

    // Pets is offered as new; the group the person had opened stays open.
    const pets = await newRow('Pets');
    expect(box('Pets')).not.toBeChecked();
    expect(subBox(within(pets).getByRole('group'), 'Vet')).not.toBeChecked();
    expect(addButton()).toHaveTextContent(/^Add 1 category and 6 subcategories$/);

    await addsOnlyTheRest(page);
  });

  it('says what was really added when the page has not read the deletion', async () => {
    const page = await tickThenDeletePets();
    expect(addButton()).toHaveTextContent(/^Add 1 category and 7 subcategories$/);

    await addsOnlyTheRest(page);
  });
});
