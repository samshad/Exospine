import { type StartupResult, type Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed, testEntry } from '@/db/testing';
import { buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const TAX_ON: Statement = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('taxEnabled', 'true', 1)",
  params: [],
};

function rateRow(
  id: string,
  name: string,
  label: string,
  thousandths: number,
  isDefault = false,
): Statement {
  return {
    sql: `INSERT INTO tax_rates (id, name, label, rate, is_default, is_archived, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, 0, 1, 1)`,
    params: [id, name, label, thousandths, isDefault ? 1 : 0],
  };
}

const HST = rateRow('hst', 'Nova Scotia HST', 'HST', 14000, true);
const GST = rateRow('gst', 'Federal GST', 'GST', 5000);
const taxedEntry = (id: string) => testEntry({ id: id as EntryId, taxRateId: 'hst' });

/** A deleted Entry in Recently Deleted that names the rate `hst`. */
function binnedEntry(id: string): readonly Statement[] {
  const entry = taxedEntry(id);
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    utcMillis(Date.now() - 1000),
    `grp-${id}`,
  );
  return [...entrySeed([entry]), ...deleteBundleStatements(bundle)];
}

function open(path: string, rates: readonly Statement[]) {
  const base = memoryStart([...ONBOARDED, TAX_ON, ...rates]);
  let result: StartupResult | undefined;
  const start = async () => (result ??= await base());
  const view = renderApp({ path, start });
  const rows = async () => {
    const ready = await start();
    if (ready.kind !== 'ready') throw new Error('not ready');
    return ready.database.client.query(
      'SELECT id, is_default, is_archived FROM tax_rates ORDER BY id',
    );
  };
  return { ...view, user: userEvent.setup(), rows };
}

const list = () => screen.findByRole('list', { name: 'Tax Rates' });
async function editorReady() {
  await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
  await screen.findByLabelText('Name');
}
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

describe('Delete a Tax Rate (stories 29, 32)', () => {
  it('deletes an unused rate at once, closes the editor, and Undo brings it back', async () => {
    const { user, rows } = open('/settings/tax-rates/gst', [HST, GST]);
    await editorReady();
    await user.type(await screen.findByLabelText('Name'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Tax rate deleted')).toBeVisible();
    expect(screen.queryByText(/unsaved changes/)).not.toBeInTheDocument();
    await closed();
    await waitFor(async () => {
      expect(
        within(await list())
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(['HST 14%Nova Scotia HSTDefault']);
    });
    expect(await rows()).toEqual([{ id: 'hst', is_default: 1, is_archived: 0 }]);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(within(await list()).getAllByRole('listitem')).toHaveLength(2);
    });
    expect(await rows()).toHaveLength(2);
  });

  it('says the delete was not kept', async () => {
    const user = userEvent.setup();
    const c = controlledStart([...ONBOARDED, TAX_ON, HST, GST]);
    renderApp({ path: '/settings/tax-rates/gst', start: c.start });
    await editorReady();
    await screen.findByLabelText('Name');
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Could not delete tax rate')).toBeVisible();
    expect(screen.queryByText('Tax rate deleted')).not.toBeInTheDocument();
  });

  it('lists a deleted rate in Recently Deleted by Name with the "Tax Rate" badge and restores it', async () => {
    const { user, router, rows } = open('/settings/tax-rates/gst', [HST, GST]);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await screen.findByText('Tax rate deleted');
    await closed();
    await act(() => router.navigate('/settings/recently-deleted'));
    const row = await screen.findByRole('listitem', { name: 'Federal GST' });
    expect(within(row).getByText('Tax Rate')).toBeVisible();
    await user.click(within(row).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Tax Rate restored')).toBeVisible();
    expect(await rows()).toEqual([
      { id: 'gst', is_default: 0, is_archived: 0 },
      { id: 'hst', is_default: 1, is_archived: 0 },
    ]);
  });
});

describe('Delete a Tax Rate in use (stories 30, 31)', () => {
  it('refuses a rate live Entries use, then "Archive instead" archives it', async () => {
    const seed = [HST, ...entrySeed([taxedEntry('e1'), taxedEntry('e2')])];
    const { user, rows } = open('/settings/tax-rates/hst', seed);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "HST 14%"' });
    expect(within(refused).getByText('2 entries use it.')).toBeVisible();
    expect(screen.queryByText('Could not delete tax rate')).not.toBeInTheDocument();
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    expect(await screen.findByText('Nova Scotia HST archived')).toBeVisible();
    expect(await rows()).toEqual([{ id: 'hst', is_default: 0, is_archived: 1 }]);
  });

  it('refuses a rate only a Recently Deleted item uses, with the deleted-item line', async () => {
    const { user } = open('/settings/tax-rates/hst', [HST, ...binnedEntry('e1')]);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "HST 14%"' });
    expect(within(refused).getByText('1 deleted item in Recently Deleted uses it.')).toBeVisible();
  });

  it('keeps the editor open behind the refusal when Cancel is pressed', async () => {
    const { user } = open('/settings/tax-rates/hst', [HST, ...entrySeed([taxedEntry('e1')])]);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "HST 14%"' });
    await user.click(within(refused).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Can\'t delete "HST 14%"' })).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'Edit Tax Rate' })).toBeVisible();
  });
});
