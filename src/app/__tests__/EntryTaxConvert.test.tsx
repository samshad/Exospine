import { entrySeed, testEntry } from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import type { Entry } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { HST, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const END = 'A transfer has no tax, so saving removes it.';

const setting = (key: string, value: string): Statement => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params: [key, value],
});
const COMMA: readonly Statement[] = [
  setting('customNumberFormat', 'true'),
  setting('thousandsSeparator', '.'),
  setting('decimalSeparator', ','),
  setting('symbolFirst', 'false'),
];

/** A saved Expense of 11.30 with HST 13% (1.30 inside it). */
const taxed = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: 'e1' as never,
    amount: 1130 as never,
    taxRateId: 'hst',
    taxLabel: 'HST',
    taxRate: 13000 as never,
    taxAmount: 130 as never,
    ...over,
  });

type Row = Record<string, string | number | null>;

function open(seed: readonly Statement[], entry: Entry = taxed()) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...seed, ...entrySeed([entry])]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const rendered = renderApp({ path: '/entries/e1', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>(
      'SELECT kind, tax_rate_id, tax_label, tax_rate, tax_amount, tax_is_manual FROM entries ORDER BY direction DESC',
    ) ?? Promise.resolve([]);
  return { ...rendered, user, rows };
}

async function editForm() {
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return dialog;
}

async function convert(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await editForm();
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  const converting = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(converting).findByRole('combobox', { name: 'From' });
  return converting;
}

const notices = (dialog: HTMLElement) =>
  within(dialog)
    .queryAllByRole('status')
    .map((note) => note.textContent);

describe('Convert notice on the Transfer form', () => {
  it('says the rate and the tax for a saved HST 13% Entry, at the top of the form', async () => {
    const { user } = open(taxSeed(HST));
    const dialog = await convert(user);
    const note = within(dialog).getByText(`This entry has HST 13% ($1.30 CAD). ${END}`);
    const from = within(dialog).getByRole('combobox', { name: 'From' });
    expect(note.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It wraps instead of scrolling sideways at 320 px (rule 10).
    expect(note).toHaveClass('wrap-anywhere');
  });

  it('says "tax" for a typed tax with no rate', async () => {
    const entry = taxed({
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: 130 as never,
      taxIsManual: true,
    });
    const { user } = open(taxSeed(HST), entry);
    const dialog = await convert(user);
    expect(notices(dialog)).toContain(`This entry has tax ($1.30 CAD). ${END}`);
  });

  it('says "tax at 13,5%" for a Custom % rate under comma marks, and drops the bracket without an amount', async () => {
    const entry = taxed({
      amount: 1000 as never,
      taxRateId: null,
      taxLabel: null,
      taxRate: 13500 as never,
      taxAmount: 119 as never,
    });
    const { user } = open(taxSeed(HST, ...COMMA), entry);
    const dialog = await convert(user);
    expect(notices(dialog)).toContain(`This entry has tax at 13,5% (1,19 $ CAD). ${END}`);
    await user.click(within(dialog).getByRole('tab', { name: 'Expense' }));
    const form = await editForm();
    await user.clear(within(form).getByLabelText('Amount'));
    await user.click(within(form).getByRole('tab', { name: 'Transfer' }));
    const again = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(again).findByRole('combobox', { name: 'From' });
    expect(notices(again)).toContain(`This entry has tax at 13,5%. ${END}`);
  });

  it('drops the bracket of a labelled rate when the amount cannot be read', async () => {
    const { user } = open(taxSeed(HST));
    const form = await editForm();
    await user.clear(within(form).getByLabelText('Amount'));
    await user.click(within(form).getByRole('tab', { name: 'Transfer' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByRole('combobox', { name: 'From' });
    expect(notices(dialog)).toContain(`This entry has HST 13%. ${END}`);
  });

  it('shows for a 0% rate', async () => {
    const entry = taxed({ taxRate: 0 as never, taxAmount: 0 as never });
    const { user } = open(taxSeed(HST), entry);
    const dialog = await convert(user);
    expect(notices(dialog)).toContain(`This entry has HST 0% ($0.00 CAD). ${END}`);
  });

  it('shows for a rate picked on the form and not saved', async () => {
    const plain = testEntry({ id: 'e1' as never });
    const { user } = open(taxSeed(HST), plain);
    const form = await editForm();
    await user.click(within(form).getByRole('button', { name: 'HST 14%' }));
    await user.click(within(form).getByRole('tab', { name: 'Transfer' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByRole('combobox', { name: 'From' });
    expect(notices(dialog)).toContain(`This entry has HST 14% ($1.47 CAD). ${END}`);
    // Back to Expense keeps the unsaved pick (`back.slices`, story 80).
    await user.click(within(dialog).getByRole('tab', { name: 'Expense' }));
    const back = await editForm();
    expect(within(back).getByRole('button', { name: 'HST 14%' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows with the Tax switch off', async () => {
    const { user } = open([...ONBOARDED, HST]);
    const dialog = await convert(user);
    expect(notices(dialog)).toContain(`This entry has HST 13% ($1.30 CAD). ${END}`);
  });

  it('shows nothing for an Entry with no tax', async () => {
    const plain = testEntry({ id: 'e1' as never });
    const { user } = open(taxSeed(HST), plain);
    const dialog = await convert(user);
    expect(notices(dialog).join(' ')).not.toMatch(/This entry has|category|equivalent/i);
  });

  it('goes back to Expense with HST 13% picked and no dialog', async () => {
    const { user } = open(taxSeed(HST));
    const dialog = await convert(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Expense' }));
    const form = await editForm();
    expect(within(form).getByRole('button', { name: 'HST 13%' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('clears the five tax columns when the Transfer saves', async () => {
    const { user, rows, router } = open(taxSeed(HST));
    const dialog = await convert(user);
    await user.click(within(dialog).getByRole('combobox', { name: 'To' }));
    await user.click(await screen.findByRole('option', { name: 'Business Chequing · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    const saved = await rows();
    expect(saved).toHaveLength(2);
    for (const row of saved) {
      expect(row).toMatchObject({
        kind: 'transfer',
        tax_rate_id: null,
        tax_label: null,
        tax_rate: null,
        tax_amount: null,
        tax_is_manual: 0,
      });
    }
  });
});
