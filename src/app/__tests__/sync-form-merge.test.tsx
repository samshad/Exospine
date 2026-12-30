/**
 * Plan §13 (QB2), "An Entry form while a merge arrives": what was typed stays; untouched, the newest
 * row shows (Boss Man, 2026-12-30, fault 7). Saving, Back or Reload afterwards loses nothing.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import {
  addEntry,
  deleteEntry,
  editEntry,
  entryStatement,
  holdings,
  markers,
  uploaded,
} from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { discard, editor, shownValue } from './helpers/sync-entry-form';
import { money } from './helpers/sync-outcomes';
import { openApp, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const entry = (id: string, cents: number) =>
  entryStatement(id, 1000, { amount: cents as MinorUnits });

/** Both Devices hold rent $11.00, tea $12.00 and bus $3.00. */
async function inStep() {
  const a = await world.device({
    seed: [entry('rent', 1100), entry('tea', 1200), entry('bus', 300)],
  });
  const b = await world.device();
  expect(await money(b)).toEqual({ rent: 1100, tea: 1200, bus: 300 });
  return { a, b };
}

/** On `a`: rent becomes $50.00, coffee $4.50 is added, bus is deleted. `b` then merges it. */
async function mergeArrives(a: Device, b: Device, more?: () => Promise<unknown>) {
  await act(async () => {
    await editEntry(a, 'rent', { amount: 5000 }, 8000);
    await addEntry(a, 'coffee', 8000, { amount: 450 as MinorUnits });
    await deleteEntry(a, 'bus', 8000);
    await more?.();
    await a.quiet();
  });
  await act(() => b.check());
  await waitFor(async () => {
    expect(await money(b)).toMatchObject({ rent: 5000, coffee: 450 });
    expect(await money(b)).not.toHaveProperty('bus');
  }, SLOW);
  await act(() => b.quiet());
}

const MERGED = { rent: 5000, tea: 1200, coffee: 450 };
const BUS_MARKER = { table_name: 'entries', row_id: 'bus', deleted_at: 8000 };

/** After one more round both Devices and both Drive files hold exactly `held` (title: cents). */
async function everywhere(a: Device, b: Device, held: Record<string, number>) {
  await act(async () => {
    await world.settle();
  });
  const rows = await b.query<{ title: string; amount: number }>(
    'SELECT title, amount FROM entries',
  );
  expect(rows).toHaveLength(Object.keys(held).length);
  expect(Object.fromEntries(rows.map((row) => [row.title, row.amount]))).toEqual(held);
  expect(await holdings(a)).toEqual(await holdings(b));
  for (const device of [a, b]) {
    const file = await uploaded(world.drive, device);
    expect(file.entries).toHaveLength(rows.length);
    expect(Object.fromEntries(file.entries.map((row) => [row.title, row.amount]))).toEqual(held);
    expect(await markers(device)).toEqual([BUS_MARKER]);
  }
}

const saved = (b: Device, title: string) =>
  waitFor(async () => {
    const found = await b.query(`SELECT id FROM entries WHERE title = '${title}'`);
    expect(found).toHaveLength(1);
  }, SLOW);

describe('§13 a merge arrives while a new Entry is typed', () => {
  async function typed() {
    const { a, b } = await inStep();
    const app = await openApp(b, '/entries/new', { from: '/overview' });
    const user = userEvent.setup();
    const form = await editor('New entry');
    await user.type(form.amount, '7');
    await user.type(form.title, 'Lunch');
    await user.click(form.button('Groceries'));
    const shown = shownValue(form.amount);
    await mergeArrives(a, b);
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBe(form.dialog);
    expect(form.amount).toBeInTheDocument();
    expect(shownValue(form.amount)).toBe(shown);
    expect(form.title).toHaveDisplayValue('Lunch');
    return { a, b, app, user, form };
  }

  it('what was typed stays, and saving it keeps all of the merge', async () => {
    const { a, b, user, form } = await typed();

    await user.click(form.button('Save'));
    await saved(b, 'Lunch');

    await everywhere(a, b, { ...MERGED, Lunch: 700 });
  });

  it('Back saves nothing and keeps all of the merge', async () => {
    const { a, b, app, user } = await typed();

    await act(async () => app.router.navigate(-1));
    await discard(user);

    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe('/overview');
    }, SLOW);
    await everywhere(a, b, MERGED);
  });

  it('Reload saves nothing and keeps all of the merge', async () => {
    const { a, b, app } = await typed();

    await act(() => app.reload());
    const form = await editor('New entry');

    expect(form.title).toHaveDisplayValue('');
    await everywhere(a, b, MERGED);
  });
});

/** `b` has the form of `tea` open; `a` then also changes `tea` to $99.00 when `sameRow`. */
async function editing(typeTitle: string | null, sameRow = false) {
  const { a, b } = await inStep();
  const app = await openApp(b, '/entries/tea', { from: '/overview' });
  const user = userEvent.setup();
  const form = await editor('Edit entry');
  expect(form.title).toHaveDisplayValue('tea');
  const opened = shownValue(form.amount);
  expect(opened).toMatch(/^12(\.00)?$/);
  if (typeTitle !== null) {
    await user.clear(form.title);
    await user.type(form.title, typeTitle);
    await user.click(form.button('Groceries'));
  }
  await mergeArrives(a, b, sameRow ? () => editEntry(a, 'tea', { amount: 9900 }, 8000) : undefined);
  expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBe(form.dialog);
  expect(form.title).toBeInTheDocument();
  expect(form.title).toHaveDisplayValue(typeTitle ?? 'tea');
  // A field nobody typed in, of a row changed there too, is judged only on an untouched form.
  if (!sameRow) expect(shownValue(form.amount)).toBe(opened);
  else if (typeTitle === null) {
    await waitFor(() => {
      expect(shownValue(form.amount)).toMatch(/^99(\.00)?$/);
    }, SLOW);
  }
  return { a, b, app, user, form };
}

describe('§13 a merge arrives while an Entry is changed', () => {
  it('what was typed stays, and saving it keeps all of the merge', async () => {
    const { a, b, user, form } = await editing('Green tea');

    await user.click(form.button('Save'));
    await saved(b, 'Green tea');

    await everywhere(a, b, { rent: 5000, 'Green tea': 1200, coffee: 450 });
  });

  it('Back saves nothing, and the row then opens as merged', async () => {
    const { a, b, app, user } = await editing('Green tea');

    await act(async () => app.router.navigate(-1));
    await discard(user);
    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe('/overview');
    }, SLOW);

    await everywhere(a, b, MERGED);
    await act(async () => app.router.navigate('/entries/tea'));
    const form = await editor('Edit entry');
    expect(form.title).toHaveDisplayValue('tea');
  });

  it('Reload drops what was typed and keeps all of the merge', async () => {
    const { a, b, app } = await editing('Green tea', true);

    await act(() => app.reload());
    const form = await editor('Edit entry');

    expect(form.title).toHaveDisplayValue('tea');
    expect(shownValue(form.amount)).toMatch(/^99(\.00)?$/);
    await everywhere(a, b, { rent: 5000, tea: 9900, coffee: 450 });
  });

  it('the same row changed there too: what was typed stays, and saving keeps the new amount', async () => {
    const { a, b, user, form } = await editing('Green tea', true);

    await user.click(form.button('Save'));
    await saved(b, 'Green tea');

    await everywhere(a, b, { rent: 5000, 'Green tea': 9900, coffee: 450 });
  });
});

describe('§13 a merge arrives while an Entry form is untouched', () => {
  // Boss Man, 2026-12-30, fault 7: an untouched form shows the newest row.
  it('the form shows the newest row, and Save keeps it', async () => {
    const { a, b, user, form } = await editing(null, true);

    // Today's Save of an untouched form writes nothing and leaves the form open.
    await user.click(form.button('Save'));
    await act(() => new Promise<void>((done) => setTimeout(done, 1000)));

    expect(shownValue(form.amount)).toMatch(/^99(\.00)?$/);
    await everywhere(a, b, { rent: 5000, tea: 9900, coffee: 450 });
  });

  it('Back asks nothing, saves nothing and keeps all of the merge', async () => {
    const { a, b, app } = await editing(null);

    await act(async () => app.router.navigate(-1));
    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe('/overview');
    }, SLOW);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await everywhere(a, b, MERGED);
  });

  it('Reload opens the row again and keeps all of the merge', async () => {
    const { a, b, app } = await editing(null);

    await act(() => app.reload());
    const form = await editor('Edit entry');

    expect(form.title).toHaveDisplayValue('tea');
    expect(shownValue(form.amount)).toMatch(/^12(\.00)?$/);
    await everywhere(a, b, MERGED);
  });
});
