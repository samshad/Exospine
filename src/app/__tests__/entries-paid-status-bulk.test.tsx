// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  listed,
  NOT_PAID,
  openPaid,
  press,
  SKIPPED,
  startClock,
  type Opened,
} from './helpers/paid-status';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

async function tick(app: Opened, title: string) {
  await app.user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
}
const ids = async (app: Opened) => (await app.stored()).map((row) => row.id);

describe('Bulk actions on waiting rows', () => {
  it('deletes a bill and a scheduled Transfer, keeps the Installment as a skipped loan entry, and Undo restores them whole', async () => {
    const app = openPaid('/entries?status=unpaid');
    await listed(NOT_PAID);
    const before = await app.stored();
    await tick(app, 'Rent');
    await press(app, 'Select all');
    await screen.findByText(/^3 selected/);
    await press(app, 'Delete');
    expect(await screen.findByText(/1 loan entry skipped\./)).toBeVisible();
    await listed(['Instalment']);
    expect(await ids(app)).toEqual(['Coffee', 'Gym', 'Instalment', 'Netflix', 'Salary']);
    expect((await app.stored()).find((row) => row.id === 'Instalment')).toEqual(
      before.find((row) => row.id === 'Instalment'),
    );
    await press(app, 'Undo');
    await listed(NOT_PAID);
    await waitFor(async () => {
      expect(await ids(app)).toHaveLength(before.length);
    });
    // Undo stamps every restored row anew, a paid one too; all else comes back as it was.
    const unstamped = (rows: Record<string, unknown>[]) =>
      rows.map((row) => ({ ...row, updated_at: null }));
    expect(unstamped(await app.stored())).toEqual(unstamped(before));
  });

  it('lets a skipped row be selected', async () => {
    const app = openPaid('/entries?status=skipped');
    await listed(SKIPPED);
    await tick(app, 'Gym');
    expect(await screen.findByText(/^1 selected/)).toBeVisible();
  });

  it('changes only the Category of a waiting bill', async () => {
    const app = openPaid('/entries?status=unpaid');
    await listed(NOT_PAID);
    const rent = async () => (await app.stored()).find((row) => row.id === 'Rent') ?? {};
    const before = await rent();
    await tick(app, 'Rent');
    await press(app, 'Category');
    const dialog = within(await screen.findByRole('dialog'));
    await app.user.click(dialog.getByRole('button', { name: 'Housing' }));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await screen.findByText(/changed to Housing/);
    const after = await rent();
    expect(after.category_id).not.toBe(before.category_id);
    expect({ ...after, category_id: null, updated_at: null }).toEqual({
      ...before,
      category_id: null,
      updated_at: null,
    });
    expect(after.status).toBe('scheduled');
  });
});
