import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { buildDeleteBundle, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, lunch, NOW } from './helpers/bin-app';
import { openCounted, twiceOnTheWay } from './helpers/press-once';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const TWO = [lunch('e1', { title: 'One' }), lunch('e2', { title: 'Two' })];

describe('Two quick presses store once', () => {
  it('Undo in the toast of a bulk Delete', async () => {
    const app = await openCounted('/entries', entrySeed(TWO));
    for (const title of ['One', 'Two']) {
      await app.user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
    }
    await app.user.click(await app.press('Delete'));
    await twiceOnTheWay(app, await app.press('Undo'));
    expect(await app.stored('INSERT')).toBe(2);
    expect(await app.query('SELECT id FROM recently_deleted')).toEqual([]);
    expect(screen.queryByText(/Could not|Couldn't/)).toBeNull();
  });

  it('"Restore all" in Recently Deleted', async () => {
    const bundle = buildDeleteBundle(TWO.map(entryTarget), utcMillis(NOW - 1000), 'g');
    const app = await openCounted('/settings/recently-deleted', [
      ...entrySeed(TWO),
      ...deleteBundleStatements(bundle),
    ]);
    await twiceOnTheWay(app, await app.press('Restore all'));
    expect(await app.stored('INSERT')).toBe(2);
    expect(screen.getAllByText('2 entries restored')).toHaveLength(1);
  });

  it.each(['Save', 'Save & add another'])('"%s" on a new Entry', async (name) => {
    const app = await openCounted('/entries/new', []);
    const dialog = within(await screen.findByRole('dialog', { name: 'New entry' }));
    await app.user.type(await dialog.findByLabelText('Amount'), '8');
    await app.user.click(dialog.getByRole('button', { name: 'Groceries' }));
    await twiceOnTheWay(app, dialog.getByRole('button', { name }), 0);
    expect(await app.stored('INSERT')).toBe(1);
  });
});
