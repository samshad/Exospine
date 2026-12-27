import { type StartupResult } from '@/db';
import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import { type BookId, type MinorUnits, taxRateFromThousandths } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const SUBTITLE = 'Shows tax fields, tax chips and the Tax report. Books are not affected.';
const ALPHA = testBook({ id: 'b-alpha' as BookId, name: 'Alpha Studio', sortOrder: 1 });

function sharedStart(seed = ONBOARDED) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(seed);
  let result: StartupResult | undefined;
  const start = async () => {
    result ??= await base();
    if (result.kind === 'ready' && opened.length === 0) opened.push(result.database);
    return result;
  };
  return { start, opened };
}

const taxSwitch = () => screen.findByRole('switch', { name: 'Tax' });

describe('Settings > Tax card', () => {
  it('shows the title, subtitle and a switch that is off, with no rates slot (stories 1 to 3)', async () => {
    renderApp({ path: '/settings', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { level: 2, name: 'Tax' })).toBeInTheDocument();
    expect(screen.getByText(SUBTITLE)).toBeInTheDocument();
    const toggle = await taxSwitch();
    await vi.waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add Tax Rate' })).not.toBeInTheDocument();
  });

  it('flashes Saved, stores true and keeps it after a reload (stories 4 and 5)', async () => {
    const user = userEvent.setup();
    const { start, opened } = sharedStart();
    const first = renderApp({ path: '/settings', start });

    const toggle = await taxSwitch();
    await vi.waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await user.click(toggle);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('link', { name: 'Add Tax Rate' })).toBeInTheDocument();
    expect(
      await opened[0]?.client.query("SELECT value FROM synced_settings WHERE key = 'taxEnabled'"),
    ).toEqual([{ value: 'true' }]);
    first.unmount();

    renderApp({ path: '/settings', start });
    const reloaded = await taxSwitch();
    await vi.waitFor(() => {
      expect(reloaded).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('sits between Formatting & Regional and Entries', async () => {
    renderApp({ path: '/settings', seed: ONBOARDED });
    await taxSwitch();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 3)).toEqual(['Formatting & Regional', 'Tax', 'Entries']);
  });

  it('leaves the Books page and the Book switcher unchanged after both toggles (story 8)', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({
      path: '/settings',
      seed: [...ONBOARDED, ...bookSeed([ALPHA])],
    });
    const switcher = () => screen.getByRole('radiogroup', { name: 'Book', hidden: true });
    const labels = () =>
      within(switcher())
        .getAllByRole('radio', { hidden: true })
        .map((r) => r.getAttribute('aria-label') ?? r.textContent);
    await screen.findByRole('radiogroup', { name: 'Book', hidden: true });
    const before = labels();

    const toggle = await taxSwitch();
    await vi.waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await user.click(toggle);
    await vi.waitFor(() => {
      expect(toggle).toHaveAttribute('aria-checked', 'true');
    });
    await vi.waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await user.click(toggle);
    await vi.waitFor(() => {
      expect(toggle).toHaveAttribute('aria-checked', 'false');
    });
    expect(screen.queryByRole('link', { name: 'Add Tax Rate' })).not.toBeInTheDocument();
    expect(labels()).toEqual(before);

    await router.navigate('/settings/books');
    const main = within(await screen.findByRole('main'));
    expect(await main.findByRole('link', { name: 'Alpha Studio' })).toBeVisible();
    expect(main.getByText('Home')).toBeVisible();
  });

  it('keeps a taxed Entry untouched after off then on (story 5)', async () => {
    const user = userEvent.setup();
    const rate = taxRateFromThousandths(5000);
    const taxed = testEntry({
      title: 'Taxed',
      taxRateId: 'gst',
      taxLabel: 'GST',
      taxRate: rate.ok ? rate.value : null,
      taxAmount: 57 as MinorUnits,
      taxIsManual: true,
    });
    const { start, opened } = sharedStart([...ONBOARDED, ...entrySeed([taxed])]);
    renderApp({ path: '/settings', start });

    const toggle = await taxSwitch();
    for (const next of ['true', 'false', 'true']) {
      await vi.waitFor(() => {
        expect(toggle).toBeEnabled();
      });
      await user.click(toggle);
      await vi.waitFor(() => {
        expect(toggle).toHaveAttribute('aria-checked', next);
      });
    }
    expect(
      await opened[0]?.client.query(
        'SELECT tax_rate_id, tax_label, tax_rate, tax_amount, tax_is_manual FROM entries',
      ),
    ).toEqual([
      { tax_rate_id: 'gst', tax_label: 'GST', tax_rate: 5000, tax_amount: 57, tax_is_manual: 1 },
    ]);
  });
});
