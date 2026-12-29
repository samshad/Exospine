import { type StartupResult } from '@/db';
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const id = (text: string) => text as CategoryId;

const SEED = [
  ...ONBOARDED,
  {
    sql: 'DELETE FROM categories',
  },
  ...categorySeed([
    testCategory({ id: id('x-a'), name: 'Alpha', sortOrder: 0 }),
    testCategory({ id: id('x-b'), name: 'Bravo', sortOrder: 1 }),
    testCategory({ id: id('x-c'), name: 'Charlie', sortOrder: 2 }),
    testCategory({ id: id('x-i'), name: 'Income One', kind: 'income', sortOrder: 0 }),
    testCategory({ id: id('x-i2'), name: 'Income Two', kind: 'income', sortOrder: 1 }),
    testCategory({ id: id('x-s1'), name: 'Sub One', parentId: id('x-a'), sortOrder: 0 }),
    testCategory({ id: id('x-s2'), name: 'Sub Two', parentId: id('x-a'), sortOrder: 1 }),
    testCategory({ id: id('x-s3'), name: 'Sub Three', parentId: id('x-a'), sortOrder: 2 }),
    testCategory({ id: id('x-old'), name: 'Sub Old', parentId: id('x-a'), isArchived: true }),
    testCategory({ id: id('x-arch'), name: 'Archived Main', isArchived: true, sortOrder: 5 }),
  ]),
];

const names = (list: HTMLElement) =>
  within(list)
    .getAllByRole('button', { name: /^(Reorder|Drag to reorder) / })
    .map((button) => button.getAttribute('aria-label')?.replace(/^(Reorder|Drag to reorder) /, ''));

describe('Subcategories in the Category editor', () => {
  it('lists the Subcategories, reorders them with Move buttons and saves with Save', async () => {
    renderApp({ path: '/settings/categories/x-a', seed: SEED });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    const section = await within(dialog).findByRole('region', { name: 'Subcategories' });
    expect(names(section)).toEqual(['Sub One', 'Sub Two', 'Sub Three']);
    expect(within(section).queryByText('Sub Old')).not.toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Add subcategory' })).toHaveAttribute(
      'href',
      '/settings/categories/new?parent=x-a',
    );
    const rowOf = (name: string) =>
      within(section)
        .getByRole('button', { name: `Drag to reorder ${name}` })
        .closest('li');
    await user.click(
      within(rowOf('Sub Three') as HTMLElement).getByRole('button', { name: 'Move up' }),
    );
    await user.click(
      within(rowOf('Sub One') as HTMLElement).getByRole('button', { name: 'Move down' }),
    );
    expect(names(section)).toEqual(['Sub Three', 'Sub One', 'Sub Two']);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(
      (await screen.findAllByRole('link', { name: /^Sub (One|Two|Three)$/ })).map(
        (link) => link.textContent,
      ),
    ).toEqual(['Sub Three', 'Sub One', 'Sub Two']);
  });

  it('asks before discarding an unsaved Subcategory order', async () => {
    renderApp({ path: '/settings/categories/x-a', seed: SEED });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    const handle = await within(dialog).findByRole('button', { name: 'Drag to reorder Sub One' });
    handle.focus();
    await user.keyboard('{ArrowDown}');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard changes?')).toBeVisible();
  });

  it('has no Subcategories section on a Subcategory or a new Category', async () => {
    renderApp({ path: '/settings/categories/x-s1', seed: SEED });
    await screen.findByRole('dialog', { name: 'Edit subcategory' });
    expect(screen.queryByRole('region', { name: 'Subcategories' })).not.toBeInTheDocument();
  });

  it('offers no way to add under an archived main Category', async () => {
    renderApp({ path: '/settings/categories/x-arch', seed: SEED });
    await screen.findByRole('dialog', { name: 'Edit category' });
    expect(screen.queryByRole('link', { name: 'Add subcategory' })).not.toBeInTheDocument();
  });

  it('ignores an archived main Category in ?parent= and opens a plain new Category', async () => {
    renderApp({ path: '/settings/categories/new?parent=x-arch', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'New category' });
    expect(await within(dialog).findByRole('radiogroup', { name: 'Level' })).toBeVisible();
  });

  it('opens a new Subcategory over the list with the parent filled in', async () => {
    const { router } = renderApp({ path: '/settings/categories/x-a', seed: SEED });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Add subcategory' }));
    expect(await screen.findByRole('dialog', { name: 'New subcategory' })).toBeVisible();
    expect(router.state.location.search).toBe('?parent=x-a');
    expect(screen.getByRole('heading', { name: 'Manage Categories', hidden: true })).toBeVisible();
  });
});

describe('Reorder mode on Manage Categories', () => {
  const open = async (start?: () => Promise<StartupResult>) => {
    const path = '/settings/categories';
    const rendered = renderApp(start === undefined ? { path, seed: SEED } : { path, start });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Reorder' }));
    return { user, ...rendered };
  };
  const mains = () => names(screen.getByRole('main'));

  it('moves main Categories with the buttons and Done saves them', async () => {
    const { user } = await open();
    expect(mains()).toEqual(['Alpha', 'Bravo', 'Charlie', 'Income One', 'Income Two']);
    expect(screen.queryByRole('link', { name: 'New category' })).not.toBeInTheDocument();
    const bravo = screen.getByRole('button', { name: 'Reorder Bravo' }).closest('li');
    await user.click(within(bravo as HTMLElement).getByRole('button', { name: 'Move up' }));
    const income = screen.getByRole('button', { name: 'Reorder Income One' }).closest('li');
    await user.click(within(income as HTMLElement).getByRole('button', { name: 'Move down' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: 'Reorder' })).toBeVisible();
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(
      expect.arrayContaining(['Bravo', 'Alpha', 'Charlie']),
    );
    const order = screen
      .getAllByRole('link')
      .map((link) => link.textContent)
      .filter((text) => /^(Alpha|Bravo|Charlie|Income One|Income Two)$/.test(text));
    expect(order).toEqual(['Bravo', 'Alpha', 'Charlie', 'Income Two', 'Income One']);
  });

  it('works from the keyboard on the handle', async () => {
    const { user } = await open();
    screen.getByRole('button', { name: 'Reorder Charlie' }).focus();
    await user.keyboard('{ArrowUp}');
    expect(mains().slice(0, 3)).toEqual(['Alpha', 'Charlie', 'Bravo']);
  });

  it('Cancel drops the changes', async () => {
    const { user } = await open();
    screen.getByRole('button', { name: 'Reorder Alpha' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    const links = (await screen.findAllByRole('link')).map((link) => link.textContent);
    expect(links.indexOf('Alpha')).toBeLessThan(links.indexOf('Bravo'));
    await user.click(screen.getByRole('button', { name: 'Reorder' }));
    expect(mains().slice(0, 2)).toEqual(['Alpha', 'Bravo']);
  });

  it('Done with no change writes nothing and leaves the mode', async () => {
    const boot = memoryStart(SEED);
    let started: Promise<StartupResult> | undefined;
    // One start for the app and the reads, so both see the same database.
    const start = () => (started ??= boot());
    const orderRows = async () => {
      const result = await start();
      if (result.kind !== 'ready') throw new Error('database not ready');
      return result.database.client.query(
        'SELECT id, sort_order, updated_at FROM categories ORDER BY id',
      );
    };
    const { user } = await open(start);
    const before = await orderRows();
    expect(before).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: 'Reorder' })).toBeVisible();
    expect(screen.queryByText("Couldn't save the new order. Try again.")).not.toBeInTheDocument();
    expect(await orderRows()).toEqual(before);
  });

  it('asks before leaving with an unsaved order, and keeps it on Keep Editing', async () => {
    const { user, router } = await open();
    screen.getByRole('button', { name: 'Reorder Charlie' }).focus();
    await user.keyboard('{ArrowUp}');
    expect(mains().slice(0, 3)).toEqual(['Alpha', 'Charlie', 'Bravo']);

    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(
      within(prompt).getByText("Your new category order isn't saved. Press Done to save it."),
    ).toBeVisible();

    await user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/categories');
    expect(mains().slice(0, 3)).toEqual(['Alpha', 'Charlie', 'Bravo']);

    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    const confirm = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await user.click(within(confirm).getByRole('button', { name: 'Discard' }));
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/accounts');

    await router.navigate('/settings/categories');
    await screen.findByRole('link', { name: 'Alpha' });
    const links = screen.getAllByRole('link').map((link) => link.textContent);
    expect(links.indexOf('Alpha')).toBeLessThan(links.indexOf('Bravo'));
    expect(links.indexOf('Bravo')).toBeLessThan(links.indexOf('Charlie'));
  });

  it('leaves without prompting when no moves were made', async () => {
    const { user, router } = await open();
    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/accounts');
  });
});

describe('Returning from a new Subcategory', () => {
  it('shows the parent editor fresh, with the new Subcategory listed', async () => {
    renderApp({ path: '/settings/categories/x-a', seed: SEED });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Add subcategory' }));
    const dialog = await screen.findByRole('dialog', { name: 'New subcategory' });
    await user.type(within(dialog).getByLabelText('Category name'), 'Fresh Sub');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const back = await screen.findByRole('dialog', { name: 'Edit category' });
    expect(within(back).getByLabelText('Category name')).toHaveValue('Alpha');
    expect(await within(back).findByText('Fresh Sub')).toBeVisible();
  });
});
