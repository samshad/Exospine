import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, Entry } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { HST, openTax, rateRow, taxSeed } from './helpers/tax-entry-seed';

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

/** An old HST 14% Entry on 11.40 whose tax is calculated, or 1.29 typed. */
const old = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: 'e1' as never,
    amount: 1140 as never,
    taxRateId: 'hst',
    taxLabel: 'HST',
    taxRate: 14000 as never,
    taxAmount: 140 as never,
    ...over,
  });
const typed = (): Entry => old({ taxAmount: 129 as never, taxIsManual: true });
/** Tax is off here: an Entry that carries tax still opens, and Tax stays hidden. */
const taxOff = (...entries: Entry[]) => [...ONBOARDED, HST, ...entrySeed(entries)];
const btn = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });
const refill = async (
  user: Awaited<ReturnType<typeof openTax>>['user'],
  field: HTMLElement,
  text: string,
) => {
  await user.clear(field);
  await user.type(field, text);
};
const columns = (over: Record<string, string | number | null>): unknown =>
  expect.objectContaining(over);

describe('Tax off keeps the hidden tax of an old Entry (story 73)', () => {
  it('an unchanged amount keeps every tax column, even a cent off the rate', async () => {
    // Imported with 1.39 where 14% of 11.40 works out to 1.40: an unchanged amount never recomputes.
    const imported = old({ taxAmount: 139 as never });
    const { dialog, user, rows } = await openTax('/entries/e1', taxOff(imported), 'Edit entry');
    expect(within(dialog).queryByText('Tax')).not.toBeInTheDocument();
    await user.click(btn(dialog, 'Yesterday'));
    await user.click(btn(dialog, 'Save'));
    await waitFor(() => {
      expect(dialog).not.toBeInTheDocument();
    });
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        columns({ tax_rate_id: 'hst', tax_rate: 14000, tax_amount: 139, tax_is_manual: 0 }),
      );
    });
  });

  it('a changed amount recomputes a rate tax', async () => {
    const { dialog, user, amount, rows } = await openTax(
      '/entries/e1',
      taxOff(old()),
      'Edit entry',
    );
    await refill(user, amount, '22.80');
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        columns({ amount: 2280, tax_amount: 280, tax_is_manual: 0 }),
      );
    });
  });

  it('a changed amount keeps a typed tax that still fits', async () => {
    const { dialog, user, amount, rows } = await openTax(
      '/entries/e1',
      taxOff(typed()),
      'Edit entry',
    );
    await refill(user, amount, '12.00');
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        columns({ amount: 1200, tax_rate: 14000, tax_amount: 129, tax_is_manual: 1 }),
      );
    });
  });

  it('a typed tax over the new amount shows the section with its error and Save waits', async () => {
    const { dialog, user, amount, rows } = await openTax(
      '/entries/e1',
      taxOff(typed()),
      'Edit entry',
    );
    await refill(user, amount, '1.00');
    await user.click(btn(dialog, 'Save'));
    expect(await within(dialog).findByText("Tax can't be more than the amount.")).toBeVisible();
    expect(within(dialog).getByLabelText('HST Amount')).toHaveFocus();
    expect((await rows())[0]).toEqual(columns({ amount: 1140, tax_amount: 129 }));
  });

  it('keeps the shown section while the person types the tax again', async () => {
    const { dialog, user, amount, rows } = await openTax(
      '/entries/e1',
      taxOff(typed()),
      'Edit entry',
    );
    await refill(user, amount, '1.00');
    await user.click(btn(dialog, 'Save'));
    await refill(user, await within(dialog).findByLabelText('HST Amount'), '0.12');
    expect(within(dialog).getByLabelText('HST Amount')).toHaveValue('0.12');
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(columns({ amount: 100, tax_amount: 12, tax_is_manual: 1 }));
    });
  });

  it('Mark paid with a changed amount saves the recomputed tax', async () => {
    const waiting = old({
      title: 'Rent',
      status: 'scheduled',
      occurredOn: '2026-12-10' as CivilDate,
      dueOn: '2026-12-10' as CivilDate,
      scheduleKind: 'upcoming',
    });
    const { dialog, user, amount, rows } = await openTax(
      '/entries/e1',
      taxOff(waiting),
      'Edit entry',
    );
    await refill(user, amount, '22.80');
    await user.click(btn(dialog, 'Mark paid'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        columns({ amount: 2280, tax_rate: 14000, tax_amount: 280, tax_is_manual: 0 }),
      );
    });
  });
});

describe('Tax on shows the stored tax of an off-the-rate Entry (story 41)', () => {
  it('Edit shows the stored 1.39 with Use calculated, and an untouched Save keeps all five', async () => {
    const { dialog, user, rows } = await openTax(
      '/entries/e1',
      taxSeed(HST, ...entrySeed([old({ taxAmount: 139 as never })])),
      'Edit entry',
    );
    expect(within(dialog).getByLabelText('HST Amount')).toHaveValue('1.39');
    expect(btn(dialog, 'Use calculated')).toBeVisible();
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        columns({
          tax_rate_id: 'hst',
          tax_label: 'HST',
          tax_rate: 14000,
          tax_amount: 139,
          tax_is_manual: 0,
        }),
      );
    });
  });
});

const setting = (key: string, value: string): Statement => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params: [key, value],
});
const COMMA = [
  setting('customNumberFormat', 'true'),
  setting('thousandsSeparator', '.'),
  setting('decimalSeparator', ','),
];
const QST = rateRow('hst', 'HST', 14975, { isDefault: true });
const REFUSED = { name: 'Can\'t delete "HST 14,975%"' };

it('reads and writes a typed tax in the comma mark', async () => {
  const { dialog, user, amount, rows } = await openTax(
    '/entries/new?account=biz',
    taxSeed(...COMMA, QST),
  );
  await user.type(amount, '11,40');
  await user.click(btn(dialog, 'Edit HST'));
  const field = within(dialog).getByLabelText('HST Amount');
  expect(field).toHaveValue('1,48');
  await refill(user, field, '1,20+0,09');
  await user.click(btn(dialog, 'Groceries'));
  await user.click(btn(dialog, 'Save'));
  await waitFor(async () => {
    expect(await rows()).toEqual([columns({ tax_amount: 129, tax_is_manual: 1 })]);
  });
});

describe('A taxed Entry deleted and restored, and its rate (stories 84, 30, 31)', () => {
  it('keeps its five tax columns and the rate stays undeletable live and in the bin', async () => {
    const { dialog, user, amount, rows, router } = await openTax(
      '/entries/new?account=biz',
      taxSeed(...COMMA, QST),
    );
    await user.type(amount, '11,40');
    await user.click(btn(dialog, 'Groceries'));
    await user.click(btn(dialog, 'Save'));
    const saved = {
      tax_rate_id: 'hst',
      tax_label: 'HST',
      tax_rate: 14975,
      tax_amount: 148,
      tax_is_manual: 0,
    };
    await waitFor(async () => {
      expect(dialog).not.toBeInTheDocument();
      expect(await rows()).toEqual([columns(saved)]);
    });
    const refuse = async (usedBy: string) => {
      await act(() => router.navigate('/settings/tax-rates/hst'));
      await user.click(await screen.findByRole('button', { name: 'Delete' }));
      const refused = await screen.findByRole('dialog', REFUSED);
      expect(within(refused).getByText(`${usedBy} uses it.`)).toBeVisible();
      expect(within(refused).getByRole('button', { name: 'Archive instead' })).toBeVisible();
      await user.click(within(refused).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', REFUSED)).toBeNull();
      });
    };
    await refuse('1 entry');
    await act(() => router.navigate('/entries'));
    await user.click(await screen.findByText('Groceries'));
    const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(editor).findByLabelText('Amount');
    await user.click(btn(editor, 'Delete'));
    await waitFor(async () => {
      expect(await rows()).toEqual([]);
    });
    await refuse('1 deleted item in Recently Deleted');
    await act(() => router.navigate('/settings/recently-deleted'));
    await user.click(btn(await screen.findByRole('listitem', { name: /Groceries/ }), 'Restore'));
    await waitFor(async () => {
      expect(await rows()).toEqual([columns({ amount: 1140, ...saved })]);
    });
    await refuse('1 entry');
  });
});
