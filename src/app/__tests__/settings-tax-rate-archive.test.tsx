import { type StartupResult, type Statement } from '@/db';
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
  flags: { isDefault?: boolean; isArchived?: boolean } = {},
): Statement {
  return {
    sql: `INSERT INTO tax_rates (id, name, label, rate, is_default, is_archived, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, 1)`,
    params: [
      id,
      name,
      label,
      thousandths,
      flags.isDefault === true ? 1 : 0,
      flags.isArchived === true ? 1 : 0,
    ],
  };
}

const HST = rateRow('hst', 'Nova Scotia HST', 'HST', 14000, { isDefault: true });
const GST = rateRow('gst', 'Federal GST', 'GST', 5000);
const OLD = rateRow('old', 'Old PST', 'PST', 7000, { isArchived: true });
const CAPTION = 'Unarchive this rate to make it the default.';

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
const items = async () => within(await list()).getAllByRole('listitem');
const defaultSwitch = () =>
  screen.getByRole('switch', { name: 'Start new business entries with this rate' });
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

describe('Archive a Tax Rate (stories 21, 25, 26)', () => {
  it('shows Archive and Delete in the footer of a saved rate only', async () => {
    const { router } = open('/settings/tax-rates/gst', [HST, GST]);
    await editorReady();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeVisible();
    await act(() => router.navigate('/settings/tax-rates/new'));
    await screen.findByRole('dialog', { name: 'Add Tax Rate' });
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('moves the rate to "Archived (1)", closes the editor and toasts with Undo', async () => {
    const { user, rows } = open('/settings/tax-rates/gst', [HST, GST]);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Federal GST archived')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
    await closed();
    expect((await items()).map((item) => item.textContent)).toEqual([
      'HST 14%Nova Scotia HSTDefault',
    ]);
    await user.click(await screen.findByRole('button', { name: 'Archived (1)' }));
    expect(screen.getByRole('link', { name: /Federal GST/ })).toBeVisible();
    expect(await rows()).toEqual([
      { id: 'gst', is_default: 0, is_archived: 1 },
      { id: 'hst', is_default: 1, is_archived: 0 },
    ]);
  });

  it('removes the Default badge when the default is archived, and Undo brings back both', async () => {
    const { user, rows } = open('/settings/tax-rates/hst', [HST, GST]);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await screen.findByText('Nova Scotia HST archived');
    await closed();
    await waitFor(async () => {
      expect((await items()).map((item) => item.textContent)).toEqual(['GST 5%Federal GST']);
    });
    expect(screen.queryByText('Default')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect((await items()).map((item) => item.textContent)).toEqual([
        'HST 14%Nova Scotia HSTDefault',
        'GST 5%Federal GST',
      ]);
    });
    expect(await rows()).toEqual([
      { id: 'gst', is_default: 0, is_archived: 0 },
      { id: 'hst', is_default: 1, is_archived: 0 },
    ]);
  });

  it("says the archive was not kept and leaves the rate as it was (story 25's failure)", async () => {
    const user = userEvent.setup();
    const c = controlledStart([...ONBOARDED, TAX_ON, HST, GST]);
    renderApp({ path: '/settings/tax-rates/gst', start: c.start });
    await editorReady();
    await screen.findByLabelText('Name');
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(
      await screen.findByText("Couldn't archive Federal GST. Nothing was changed."),
    ).toBeVisible();
    expect(screen.queryByText('Federal GST archived')).not.toBeInTheDocument();
  });

  it('says the Undo was not kept and the rate stays archived (story 26)', async () => {
    const user = userEvent.setup();
    const c = controlledStart([...ONBOARDED, TAX_ON, HST, GST]);
    renderApp({ path: '/settings/tax-rates/gst', start: c.start });
    await editorReady();
    await screen.findByLabelText('Name');
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await screen.findByText('Federal GST archived');
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Federal GST stays archived.")).toBeVisible();
  });
});

describe('Archived rates (stories 27, 28)', () => {
  it('opens an archived rate from "Archived (n)" with Unarchive, a disabled default switch and its caption', async () => {
    const { user } = open('/settings', [HST, OLD]);
    await user.click(await screen.findByRole('button', { name: 'Archived (1)' }));
    await user.click(screen.getByRole('link', { name: /Old PST/ }));
    await editorReady();
    expect(screen.getByRole('button', { name: 'Unarchive' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    expect(defaultSwitch()).toBeDisabled();
    expect(defaultSwitch()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(CAPTION)).toBeVisible();
  });

  it('shows no caption and an enabled switch on a live rate', async () => {
    open('/settings/tax-rates/gst', [HST, GST]);
    await editorReady();
    expect(defaultSwitch()).toBeEnabled();
    expect(screen.queryByText(CAPTION)).not.toBeInTheDocument();
  });

  it('unarchives to the list, not as the default, with "<name> unarchived"', async () => {
    const { user, rows } = open('/settings/tax-rates/old', [GST, OLD]);
    await editorReady();
    await user.click(screen.getByRole('button', { name: 'Unarchive' }));
    expect(await screen.findByText('Old PST unarchived')).toBeVisible();
    await closed();
    expect((await items()).map((item) => item.textContent)).toEqual([
      'GST 5%Federal GST',
      'PST 7%Old PST',
    ]);
    expect(screen.queryByText('Default')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Archived/ })).not.toBeInTheDocument();
    expect(await rows()).toEqual([
      { id: 'gst', is_default: 0, is_archived: 0 },
      { id: 'old', is_default: 0, is_archived: 0 },
    ]);
  });

  it('says the unarchive was not kept (story 28)', async () => {
    const user = userEvent.setup();
    const c = controlledStart([...ONBOARDED, TAX_ON, GST, OLD]);
    renderApp({ path: '/settings/tax-rates/old', start: c.start });
    await editorReady();
    await screen.findByLabelText('Name');
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Unarchive' }));
    expect(
      await screen.findByText("Couldn't unarchive Old PST. Nothing was changed."),
    ).toBeVisible();
  });
});
