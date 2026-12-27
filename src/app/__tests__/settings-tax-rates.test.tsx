import { type Statement, type StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { type MinorUnits, taxRateFromThousandths } from '@/domain';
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
  flags: { isDefault?: boolean; updatedAt?: number } = {},
): Statement {
  return {
    sql: `INSERT INTO tax_rates (id, name, label, rate, is_default, is_archived, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, 0, 1, ?)`,
    params: [id, name, label, thousandths, flags.isDefault === true ? 1 : 0, flags.updatedAt ?? 1],
  };
}

/** Opens `path` with Tax on (unless `on` is false) and the given rates; keeps the database to query. */
function open(path: string, rates: readonly Statement[] = [], on = true) {
  const base = memoryStart([...ONBOARDED, ...(on ? [TAX_ON] : []), ...rates]);
  let result: StartupResult | undefined;
  const start = async () => (result ??= await base());
  const view = renderApp({ path, start });
  const rows = async () => {
    const ready = await start();
    if (ready.kind !== 'ready') throw new Error('not ready');
    return ready.database.client.query(
      'SELECT id, name, label, rate, is_default FROM tax_rates ORDER BY name',
    );
  };
  return { ...view, user: userEvent.setup(), rows, start };
}

const list = () => screen.findByRole('list', { name: 'Tax Rates' });
const field = (name: string) => screen.findByLabelText(name);
const defaultSwitch = () =>
  screen.getByRole('switch', { name: 'Start new business entries with this rate' });
const saveButton = () => screen.getByRole('button', { name: /^Save$/ });
const HST = rateRow('hst', 'Nova Scotia HST', 'HST', 14000, { isDefault: true });
const GST = rateRow('gst', 'Federal GST', 'GST', 5000);

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  values: { name?: string; label?: string; rate?: string },
) {
  for (const [label, text] of [
    ['Name', values.name],
    ['Label', values.label],
    ['Rate %', values.rate],
  ] as const) {
    if (text === undefined) continue;
    const input = await field(label);
    await user.clear(input);
    await user.type(input, text);
  }
}

describe('Settings > Tax Rates list', () => {
  it('shows the empty line and Add Tax Rate, and opens no editor (stories 12 to 14)', async () => {
    open('/settings');
    expect(
      await screen.findByText('No Tax Rates yet. Add the rate you charge or pay.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add Tax Rate' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows no empty line when only archived rates exist', async () => {
    open('/settings', [GST, { sql: 'UPDATE tax_rates SET is_archived = 1', params: [] }]);
    expect(await screen.findByRole('button', { name: 'Archived (1)' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add Tax Rate' })).toBeVisible();
    expect(screen.queryByText(/No Tax Rates yet/)).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Tax Rates' })).not.toBeInTheDocument();
  });

  it('lists the Default first, then A to Z, as "HST 14%" with the Name under it (stories 9 to 11)', async () => {
    open('/settings', [GST, HST, rateRow('on', 'Ontario HST', 'HST', 13000)]);
    const items = within(await list()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'HST 14%Nova Scotia HSTDefault',
      'GST 5%Federal GST',
      'HST 13%Ontario HST',
    ]);
  });

  it('shows no list while Tax is off, and the same list with the same Default after off then on (story 6)', async () => {
    const { user } = open('/settings', [HST, GST]);
    await list();
    const toggle = await screen.findByRole('switch', { name: 'Tax' });
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await user.click(toggle);
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Tax Rates' })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await user.click(toggle);
    const items = within(await list()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'HST 14%Nova Scotia HSTDefault',
      'GST 5%Federal GST',
    ]);
  });
});

describe('Tax Rates with a custom decimal mark', () => {
  const setting = (key: string, value: string): Statement => ({
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
    params: [key, value],
  });
  const COMMA = [
    setting('customNumberFormat', 'true'),
    setting('thousandsSeparator', '.'),
    setting('decimalSeparator', ','),
  ];

  it('lists, prefills and saves the rate with the mark the person chose', async () => {
    const { user, rows } = open('/settings', [
      ...COMMA,
      rateRow('qst', 'Quebec QST', 'QST', 14975, { isDefault: true }),
    ]);
    expect(
      (await within(await list()).findAllByRole('listitem')).map((i) => i.textContent),
    ).toEqual(['QST 14,975%Quebec QSTDefault']);
    await user.click(within(await list()).getByRole('link', { name: /Quebec QST/ }));
    expect(await field('Rate %')).toHaveValue('14,975');
    await fill(user, { rate: '9,5' });
    await user.click(saveButton());
    await screen.findByText('Saved.');
    await waitFor(async () => {
      expect((await rows()).map((r) => r.rate)).toEqual([9500]);
    });
  });

  it('refuses a point when the mark is a comma', async () => {
    const { user } = open('/settings/tax-rates/new', COMMA);
    await screen.findByRole('dialog', { name: 'Add Tax Rate' });
    await fill(user, { name: 'X', label: 'X', rate: '9.5' });
    await user.click(saveButton());
    expect(await screen.findByText('Enter a tax rate from 0 to 99,99%.')).toBeVisible();
  });
});

describe('Add Tax Rate', () => {
  it('saves a rate, closes, toasts Saved. and lists it with the Default badge (stories 15, 22)', async () => {
    const { user, rows } = open('/settings');
    await user.click(await screen.findByRole('link', { name: 'Add Tax Rate' }));
    await screen.findByRole('dialog', { name: 'Add Tax Rate' });
    expect(await field('Name')).toHaveFocus();
    expect(await field('Rate %')).toHaveAttribute('inputmode', 'decimal');
    await fill(user, { name: '  Nova Scotia HST ', label: 'HST', rate: '14' });
    await user.click(defaultSwitch());
    await user.click(saveButton());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(
      (await within(await list()).findAllByRole('listitem')).map((i) => i.textContent),
    ).toEqual(['HST 14%Nova Scotia HSTDefault']);
    expect(await rows()).toEqual([
      expect.objectContaining({
        name: 'Nova Scotia HST',
        label: 'HST',
        rate: 14000,
        is_default: 1,
      }),
    ]);
  });

  it('shows each problem under its field after Save and saves nothing (stories 16, 17, 19)', async () => {
    const { user, rows } = open('/settings/tax-rates/new', [HST]);
    await screen.findByRole('dialog', { name: 'Add Tax Rate' });
    expect(screen.queryByText('Enter a name.')).not.toBeInTheDocument();
    await user.click(saveButton());
    expect(await screen.findByText('Enter a name.')).toBeVisible();
    expect(screen.getByText('Enter a label.')).toBeVisible();
    expect(screen.getByText('Enter a tax rate from 0 to 99.99%.')).toBeVisible();
    await fill(user, { name: ' nova scotia hst', label: 'X', rate: '100' });
    await user.click(saveButton());
    expect(
      await screen.findByText('A Tax Rate called "nova scotia hst" already exists.'),
    ).toBeVisible();
    expect(screen.getByText('Enter a tax rate from 0 to 99.99%.')).toBeVisible();
    expect(await rows()).toHaveLength(1);
  });

  it('allows the same Label twice and a 0% rate (stories 17, 18, 20)', async () => {
    const { user, rows } = open('/settings/tax-rates/new', [HST]);
    await screen.findByRole('dialog', { name: 'Add Tax Rate' });
    await fill(user, { name: 'Exempt HST', label: 'HST', rate: '0' });
    await user.click(saveButton());
    await screen.findByText('Saved.');
    expect(await rows()).toEqual([
      expect.objectContaining({ name: 'Exempt HST', label: 'HST', rate: 0, is_default: 0 }),
      expect.objectContaining({ name: 'Nova Scotia HST', label: 'HST', rate: 14000 }),
    ]);
  });
});

describe('Edit Tax Rate', () => {
  it('a second default moves the badge, and turning it off leaves none (stories 22, 23)', async () => {
    const { user, rows } = open('/settings', [HST, GST]);
    await user.click(await within(await list()).findByRole('link', { name: /Federal GST/ }));
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    expect(defaultSwitch()).toHaveAttribute('aria-checked', 'false');
    await user.click(defaultSwitch());
    await user.click(saveButton());
    await screen.findByText('Saved.');
    await waitFor(async () => {
      expect((await rows()).map((r) => r.is_default)).toEqual([1, 0]);
    });
    const badge = async () =>
      within(await list())
        .getAllByRole('listitem')
        .filter((item) => item.textContent.includes('Default'))
        .map((item) => item.textContent);
    await waitFor(async () => {
      expect(await badge()).toEqual(['GST 5%Federal GSTDefault']);
    });
    await user.click(within(await list()).getByRole('link', { name: /Federal GST/ }));
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    await user.click(defaultSwitch());
    await user.click(saveButton());
    await waitFor(async () => {
      expect(await badge()).toEqual([]);
    });
    expect((await rows()).map((r) => r.is_default)).toEqual([0, 0]);
  });

  it('shows the switch off on the older of two seeded defaults (rule 11)', async () => {
    const { user } = open('/settings', [
      rateRow('older', 'Older', 'A', 1000, { isDefault: true, updatedAt: 5 }),
      rateRow('newer', 'Newer', 'B', 2000, { isDefault: true, updatedAt: 9 }),
    ]);
    await user.click(await within(await list()).findByRole('link', { name: /Older/ }));
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    expect(defaultSwitch()).toHaveAttribute('aria-checked', 'false');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await user.click(await within(await list()).findByRole('link', { name: /Newer/ }));
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    expect(defaultSwitch()).toHaveAttribute('aria-checked', 'true');
  });

  it('leaves a seeded Entry tax unchanged when 13% becomes 15% (story 24)', async () => {
    const rate = taxRateFromThousandths(13000);
    const taxed = testEntry({
      title: 'Taxed',
      taxRateId: 'on',
      taxLabel: 'HST',
      taxRate: rate.ok ? rate.value : null,
      taxAmount: 150 as MinorUnits,
    });
    const { user, start } = open('/settings/tax-rates/on', [
      rateRow('on', 'Ontario HST', 'HST', 13000),
      ...entrySeed([taxed]),
    ]);
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    await fill(user, { rate: '15' });
    await user.click(saveButton());
    await screen.findByText('Saved.');
    const ready = await start();
    if (ready.kind !== 'ready') throw new Error('not ready');
    const client = ready.database.client;
    expect(await client.query('SELECT rate FROM tax_rates')).toEqual([{ rate: 15000 }]);
    expect(await client.query('SELECT tax_label, tax_rate, tax_amount FROM entries')).toEqual([
      { tax_label: 'HST', tax_rate: 13000, tax_amount: 150 },
    ]);
  });
});

describe('Routed editor (D3, D7, story 33)', () => {
  it('opens over the Tax card, Back closes it, and Back on a dirty form asks to discard', async () => {
    const { user, router } = open('/settings', [HST]);
    await user.click(await within(await list()).findByRole('link', { name: /Nova Scotia HST/ }));
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    expect(router.state.location.pathname).toBe('/settings/tax-rates/hst');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Tax', hidden: true }),
    ).toBeInTheDocument();
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe('/settings');

    await user.click(within(await list()).getByRole('link', { name: /Nova Scotia HST/ }));
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    await user.type(await field('Name'), ' 2');
    await act(() => router.navigate(-1));
    expect(await screen.findByText('You have unsaved changes in this Tax Rate.')).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/tax-rates/hst');
  });

  it('shows Settings behind /settings/tax-rates/new opened by address', async () => {
    open('/settings/tax-rates/new');
    await screen.findByRole('dialog', { name: 'Add Tax Rate' });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Tax', hidden: true }),
    ).toBeInTheDocument();
  });

  it('opens a rate by address while Tax is off (story 33)', async () => {
    open('/settings/tax-rates/hst', [HST], false);
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    expect(await field('Name')).toHaveValue('Nova Scotia HST');
    expect(screen.queryByRole('list', { name: 'Tax Rates' })).not.toBeInTheDocument();
  });

  it('says so when the rate in the address is gone', async () => {
    open('/settings/tax-rates/missing', [HST]);
    expect(await screen.findByText('Could not open the Tax Rate.')).toBeVisible();
  });
});

describe('Tax Rate failures', () => {
  it('says the Tax Rates could not load and lists them after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart([...ONBOARDED, TAX_ON, HST]);
    controlled.control.failReads = /FROM tax_rates/;
    renderApp({ path: '/settings', start: controlled.start });
    expect(await screen.findByText('Could not load your Tax Rates.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Add Tax Rate' })).not.toBeInTheDocument();
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(
      await within(await list()).findByRole('link', { name: /Nova Scotia HST/ }),
    ).toBeVisible();
  });

  it('shows the failure text when a save is refused', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart([...ONBOARDED, TAX_ON, HST]);
    renderApp({ path: '/settings/tax-rates/hst', start: controlled.start });
    await screen.findByRole('dialog', { name: 'Edit Tax Rate' });
    await user.type(await field('Name'), ' 2');
    controlled.stop();
    await user.click(saveButton());
    expect(
      await screen.findByText("Couldn't save Nova Scotia HST 2. Nothing was changed."),
    ).toBeVisible();
  });
});
