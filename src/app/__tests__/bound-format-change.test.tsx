import { entrySeed } from '@/db/testing';
import type { MinorUnits, TaxRate } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = [
  ...ONBOARDED,
  ...entrySeed([
    dec('Low', '2026-12-03', { amount: 4900 as MinorUnits }),
    dec('Middle', '2026-12-04', {
      amount: 120_000 as MinorUnits,
      taxRate: 7500 as TaxRate,
      taxAmount: 8372 as MinorUnits,
    }),
    dec('High', '2026-12-05', { amount: 600_000 as MinorUnits }),
  ]),
];

type App = ReturnType<typeof openSummary>;

async function go(app: App, path: string) {
  await act(async () => {
    await app.router.navigate(path);
  });
}

/** Settings, Formatting: presses the chip of one number format. */
async function pickFormat(app: App, name: string) {
  await go(app, '/settings/formatting');
  await app.user.click(await screen.findByRole('button', { name }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  });
}

async function rowsAre(names: readonly string[]) {
  await waitFor(() => {
    const shown = ['Low', 'Middle', 'High'].filter(
      (name) => screen.queryAllByRole('button', { name: new RegExp(name) }).length > 0,
    );
    expect(shown).toEqual(names);
  });
}

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

it('Custom Report: Back after a format change keeps the typed tax rate', async () => {
  const app = openSummary('/settings/formatting', [TAX_ON, ...SEED]);
  await pickFormat(app, '1,234.56');
  await go(app, '/reports/custom');
  await waitFor(() => {
    expect(screen.getByLabelText('Minimum')).toBeEnabled();
  });
  await app.user.click(screen.getByRole('radio', { name: 'Specific rate' }));
  await app.user.type(await screen.findByLabelText('Rate (%)'), '7.5');
  await rowsAre(['Middle']);
  await pickFormat(app, '1.234,56');
  await act(async () => {
    await app.router.navigate(-1);
  });
  expect(await screen.findByLabelText('Rate (%)')).toHaveValue('7,5');
  await rowsAre(['Middle']);
  expect(screen.getByRole('button', { name: 'Remove filter: Tax rate: 7,5%' })).toBeVisible();
});

describe('a typed bound after the number format changes', () => {
  it.each([
    ['50,00', '1.234,56', '1,234.56', ['Middle', 'High'], /Over 50(\.00)?$/, '50.00'],
    ['50.00', '1,234.56', '1.234,56', ['Middle', 'High'], /Over 50(,00)?$/, '50,00'],
    ['1.234,50', '1.234,56', '1,234.56', ['High'], /Over 1,?234\.50$/, '1,234.50'],
  ])(
    'Saved Report: %s typed under %s keeps its amount under %s',
    async (typed, then, now, rows, chip, field) => {
      const app = openSummary('/settings/formatting', SEED);
      await pickFormat(app, then);
      await go(app, '/reports/custom');
      const min = await screen.findByLabelText('Minimum');
      await waitFor(() => {
        expect(min).toBeEnabled();
      });
      await app.user.type(min, typed);
      await rowsAre(rows);
      await app.user.click(screen.getByRole('button', { name: 'Save Report' }));
      const dialog = await screen.findByRole('dialog');
      await app.user.type(within(dialog).getByRole('textbox'), 'Big ones');
      await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(app.router.state.location.pathname).toMatch(/custom\/.+/);
      });
      const { pathname } = app.router.state.location;
      await pickFormat(app, now);
      await go(app, pathname);
      await screen.findByRole('button', { name: /High/ });
      await rowsAre(rows);
      expect(screen.getByRole('button', { name: /^Remove filter: Over/ })).toHaveAccessibleName(
        chip,
      );
      expect(screen.getByLabelText('Minimum')).toHaveValue(field);
      expect(screen.queryByText('Edited')).toBeNull();
    },
  );
});
