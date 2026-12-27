import { categorySeed, savedTitleSeed, testCategory, testSavedTitle } from '@/db/testing';
import type { CategoryId, SavedTitleId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const SEED = [
  ...ONBOARDED,
  ...categorySeed([testCategory({ id: 'c-fun' as CategoryId, name: 'Fun', sortOrder: 0 })]),
  ...savedTitleSeed([
    testSavedTitle({
      id: 't-apple' as SavedTitleId,
      pattern: 'Apple',
      categoryId: 'c-fun' as CategoryId,
    }),
  ]),
];

const FAIL_DELETES = {
  sql: "CREATE TRIGGER t BEFORE DELETE ON saved_titles BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

async function open(path = '/settings/saved-titles/t-apple', seed = SEED) {
  renderApp({ path, seed });
  return start();
}

async function start() {
  const user = userEvent.setup();
  const title = /^(Edit|New) Saved Title$/;
  const editor = await screen.findByRole('dialog', { name: title });
  await screen.findByLabelText('Title');
  return { user, editor };
}

describe('Saved Title delete', () => {
  it('asks "Delete Title?" and Cancel keeps the title', async () => {
    const { user, editor } = await open();
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Title?' });
    expect(
      within(confirm).getByText('This title will be removed. It cannot be undone.'),
    ).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Delete Title?' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'Edit Saved Title' })).toBeVisible();
    expect(screen.queryByText('Saved Title deleted')).toBeNull();
  });

  it('stacks the confirm buttons below 640px with 44px targets', async () => {
    const { user, editor } = await open();
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Title?' });
    const footer = confirm.querySelector('[data-slot="dialog-footer"]');
    expect(footer?.className).toContain('flex-col');
    for (const name of ['Cancel', 'Delete']) {
      expect(within(confirm).getByRole('button', { name }).className).toContain('min-h-[44px]');
    }
  });

  it('deletes it, closes the editor and removes the row', async () => {
    const { user, editor } = await open();
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Title?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Saved Title deleted')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Undo')).toBeNull();
    const main = within(await screen.findByRole('main'));
    await waitFor(() => {
      expect(main.queryByText('Apple')).not.toBeInTheDocument();
    });
  });

  it('offers no Delete on a new Saved Title', async () => {
    const { editor } = await open('/settings/saved-titles/new');
    expect(within(editor).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('shows Could not delete Saved Title when the delete was not kept', async () => {
    const c = controlledStart(SEED);
    renderApp({ path: '/settings/saved-titles/t-apple', start: c.start });
    const { user, editor } = await start();
    c.stop();
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Title?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Could not delete Saved Title')).toBeVisible();
    expect(screen.queryByText('Saved Title deleted')).toBeNull();
  });

  it('shows no failure text while the delete is retrying', async () => {
    renderApp({
      path: '/settings/saved-titles/t-apple',
      start: controlledStart([...SEED, FAIL_DELETES]).start,
    });
    const { user, editor } = await start();
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Title?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not delete Saved Title')).toBeNull();
    expect(screen.queryByText('Saved Title deleted')).toBeNull();
  });
});
