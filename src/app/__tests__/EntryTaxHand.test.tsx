import { entrySeed, testEntry } from '@/db/testing';
import type { Entry } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { GST, HST, openTax, taxSeed } from './helpers/tax-entry-seed';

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

/** A stored HST 13% Entry on 11.30; `typed` makes its 1.29 a hand-entered tax. */
const stored = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: 'e1' as never,
    amount: 1130 as never,
    taxRateId: 'hst',
    taxLabel: 'HST',
    taxRate: 13000 as never,
    taxAmount: 130 as never,
    ...over,
  });
const typedTax = (): Entry => stored({ taxAmount: 129 as never, taxIsManual: true });
/** A typed 1.30 with no rate (story 64). */
const handOnly = (): Entry =>
  stored({ taxRateId: null, taxLabel: null, taxRate: null, taxIsManual: true });
const btn = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });
const none = (dialog: HTMLElement, name: string) => {
  expect(within(dialog).queryByRole('button', { name })).not.toBeInTheDocument();
};
const edit = (entry: Entry, seed = taxSeed(HST, ...entrySeed([entry]))) =>
  openTax('/entries/e1', seed, 'Edit entry');
const refill = async (
  user: Awaited<ReturnType<typeof edit>>['user'],
  field: HTMLElement,
  v: string,
) => {
  await user.clear(field);
  if (v !== '') await user.type(field, v);
};

describe('Edit and Use calculated', () => {
  it('Edit HST then 1.29 saves the typed tax as manual', async () => {
    const { dialog, user, amount, rows } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Edit HST'));
    const field = within(dialog).getByLabelText('HST Amount');
    expect(field).toHaveValue('1.40');
    await refill(user, field, '1.29');
    await user.click(btn(dialog, 'Groceries'));
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect(await rows()).toEqual([
        expect.objectContaining({
          tax_rate_id: 'hst',
          tax_label: 'HST',
          tax_rate: 14000,
          tax_amount: 129,
          tax_is_manual: 1,
        }),
      ]);
    });
  });

  it('Use calculated puts the rate figure back', async () => {
    const { dialog, user, amount } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Edit HST'));
    await refill(user, within(dialog).getByLabelText('HST Amount'), '1.29');
    await user.click(btn(dialog, 'Use calculated'));
    expect(within(dialog).getByText('HST Amount $1.40 CAD')).toBeVisible();
    expect(btn(dialog, 'Edit HST')).toBeVisible();
  });

  it('keeps the typed tax on a tap of the pressed chip and drops it for another rate (O7)', async () => {
    const { dialog, user, amount } = await openTax('/entries/new?account=biz', taxSeed(HST, GST));
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Edit HST'));
    await refill(user, within(dialog).getByLabelText('HST Amount'), '1.29');
    await user.click(btn(dialog, 'HST 14%'));
    expect(within(dialog).getByLabelText('HST Amount')).toHaveValue('1.29');
    await user.click(btn(dialog, 'GST 5%'));
    expect(within(dialog).queryByLabelText('GST Amount')).toBeNull();
    expect(within(dialog).getByText('GST Amount $0.54 CAD')).toBeVisible();
  });

  it('offers Edit for a rate and Custom % only, and Use calculated never for a hand-only tax', async () => {
    const { dialog, user, amount } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Custom %'));
    await user.type(within(dialog).getByLabelText('Rate %'), '13');
    await user.click(btn(dialog, 'Edit Tax'));
    expect(btn(dialog, 'Use calculated')).toBeVisible();
    await user.click(btn(dialog, 'No tax'));
    none(dialog, 'Edit Tax');
    none(dialog, 'Use calculated');
  });

  it('keeps a typed tax when the Custom Rate % field is edited (ADR 0039)', async () => {
    const { dialog, user, amount } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Custom %'));
    await user.type(within(dialog).getByLabelText('Rate %'), '13');
    await user.click(btn(dialog, 'Edit Tax'));
    await refill(user, within(dialog).getByLabelText('Tax Amount'), '1.29');
    await user.type(within(dialog).getByLabelText('Rate %'), '.5');
    expect(within(dialog).getByLabelText('Rate %')).toHaveValue('13.5');
    expect(within(dialog).getByLabelText('Tax Amount')).toHaveValue('1.29');
  });

  it('keeps a hand-only Entry tax while it fits, with no Edit and no Use calculated', async () => {
    const { dialog, user, amount, rows } = await edit(handOnly());
    expect(within(dialog).getByLabelText('Tax Amount')).toHaveValue('1.30');
    none(dialog, 'Use calculated');
    none(dialog, 'Edit Tax');
    await refill(user, amount, '11.31');
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        expect.objectContaining({
          amount: 1131,
          tax_rate: null,
          tax_amount: 130,
          tax_is_manual: 1,
        }),
      );
    });
  });
});

describe('A typed tax when the amount is fixed', () => {
  it('keeps 1.29 and the rate with the note; Use calculated recomputes', async () => {
    const { dialog, user, amount, rows } = await edit(typedTax());
    await refill(user, amount, '11.03');
    expect(within(dialog).getByText('Check the tax. The amount changed.')).toBeVisible();
    expect(within(dialog).getByLabelText('HST Amount')).toHaveValue('1.29');
    expect(btn(dialog, 'HST 13%')).toHaveAttribute('aria-pressed', 'true');
    await user.click(btn(dialog, 'Save'));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        expect.objectContaining({
          amount: 1103,
          tax_rate: 13000,
          tax_amount: 129,
          tax_is_manual: 1,
        }),
      );
    });
  });

  it('Use calculated after the fix shows the figure at the rate', async () => {
    const { dialog, user, amount } = await edit(typedTax());
    await refill(user, amount, '11.03');
    await user.click(btn(dialog, 'Use calculated'));
    expect(within(dialog).getByText('HST Amount $1.27 CAD')).toBeVisible();
    expect(within(dialog).queryByText('Check the tax. The amount changed.')).toBeNull();
  });

  it('recomputes at once without a typed tax', async () => {
    const { dialog, user, amount } = await edit(stored());
    await refill(user, amount, '11.03');
    expect(within(dialog).getByText('HST Amount $1.27 CAD')).toBeVisible();
    expect(within(dialog).queryByText('Check the tax. The amount changed.')).toBeNull();
  });

  it.each([
    ['a typed HST', typedTax, 'HST Amount', 129],
    ['a hand-only tax (story 64)', handOnly, 'Tax Amount', 130],
  ] as const)(
    'shows the too-big error when the amount shrinks below %s, and Save waits',
    async (_name, entry, label, tax) => {
      const { dialog, user, amount, rows } = await edit(entry());
      await refill(user, amount, '1.00');
      await user.click(btn(dialog, 'Save'));
      expect(await within(dialog).findByText("Tax can't be more than the amount.")).toBeVisible();
      expect(within(dialog).getByLabelText(label)).toHaveFocus();
      expect((await rows())[0]).toEqual(expect.objectContaining({ amount: 1130, tax_amount: tax }));
    },
  );
});

describe('Hand-entered errors block Save (S6)', () => {
  const cases = [
    ['11.40', '99', "Tax can't be more than the amount."],
    ['11.40', '', 'Enter the tax as an amount of 0 or more.'],
    ['11.40', '-1', 'Enter the tax as an amount of 0 or more.'],
    ['11.40', '1+', 'Enter the tax as an amount of 0 or more.'],
    ['11.40', '1.234', 'CAD amounts can have at most 2 decimals'],
  ] as const;
  it.each(cases)(
    'on %s a typed tax "%s" says "%s" and nothing is saved',
    async (value, text, message) => {
      const { dialog, user, amount, rows } = await openTax(
        '/entries/new?account=biz',
        taxSeed(HST),
      );
      await user.type(amount, value);
      await user.click(btn(dialog, 'Edit HST'));
      await refill(user, within(dialog).getByLabelText('HST Amount'), text);
      await user.click(btn(dialog, 'Groceries'));
      await user.click(btn(dialog, 'Save'));
      expect(await within(dialog).findByText(message)).toBeVisible();
      expect(within(dialog).getByLabelText('HST Amount')).toHaveFocus();
      expect(await rows()).toEqual([]);
    },
  );

  it('shows the section with the error on an old Entry while Tax is off', async () => {
    const seed = [...ONBOARDED, HST, ...entrySeed([typedTax()])];
    const { dialog, user, amount, rows } = await edit(typedTax(), seed);
    expect(within(dialog).queryByText('Tax')).not.toBeInTheDocument();
    await refill(user, amount, '1.00');
    await user.click(btn(dialog, 'Save'));
    expect(await within(dialog).findByText("Tax can't be more than the amount.")).toBeVisible();
    expect(within(dialog).getByLabelText('HST Amount')).toHaveFocus();
    expect((await rows())[0]).toEqual(expect.objectContaining({ amount: 1130, tax_amount: 129 }));
  });
});

describe('A refused Save focuses the tax field with the error', () => {
  const EXCEEDS = "Tax can't be more than the amount.";
  /** A new Entry on 11.40 with Custom % open at `rate` and, when given, a typed tax. */
  const custom = async (rate: string, typed?: string) => {
    const opened = await openTax('/entries/new?account=biz', taxSeed(HST));
    const { dialog, user, amount } = opened;
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Custom %'));
    const rateField = within(dialog).getByLabelText('Rate %');
    await user.type(rateField, rate);
    if (typed !== undefined) {
      await user.click(btn(dialog, 'Edit Tax'));
      await refill(user, within(dialog).getByLabelText('Tax Amount'), typed);
    }
    return { ...opened, rateField };
  };

  it('puts a too-big tax in Tax Amount, and typing never moves the focus', async () => {
    const { dialog, user } = await custom('13', '99');
    const tax = within(dialog).getByLabelText('Tax Amount');
    await user.click(btn(dialog, 'Groceries'));
    await user.click(btn(dialog, 'Save'));
    expect(await within(dialog).findByText(EXCEEDS)).toBeVisible();
    expect(tax).toHaveFocus();
    // Keys go to whatever has the focus, so a jump would send them to another field.
    await user.keyboard('{Control>}a{/Control}1.29');
    expect(within(dialog).queryByText(EXCEEDS)).toBeNull();
    expect(tax).toHaveFocus();
    expect(tax).toHaveValue('1.29');
  });

  it('moves the focus again on the next refused Save', async () => {
    const { dialog, user } = await custom('13', '99');
    const tax = within(dialog).getByLabelText('Tax Amount');
    await user.click(btn(dialog, 'Groceries'));
    for (const press of [1, 2]) {
      await user.click(btn(dialog, 'Save'));
      await waitFor(() => {
        expect(tax, `press ${String(press)}`).toHaveFocus();
      });
    }
  });

  it('puts a wrong rate in "Rate %"', async () => {
    const { dialog, user, rateField } = await custom('150');
    await user.click(btn(dialog, 'Groceries'));
    await user.click(btn(dialog, 'Save'));
    await waitFor(() => {
      expect(rateField).toHaveFocus();
    });
    expect(rateField).toBeInvalid();
  });

  it('still focuses a missing Category above it first', async () => {
    const { dialog, user } = await custom('13', '99');
    await user.click(btn(dialog, 'Save'));
    expect(await within(dialog).findByText(EXCEEDS)).toBeVisible();
    expect(within(dialog).getByLabelText('Tax Amount')).not.toHaveFocus();
    expect(within(dialog).getByLabelText('Rate %')).not.toHaveFocus();
    expect(within(dialog).getByRole('group', { name: /Category/ })).toContainElement(
      document.activeElement as HTMLElement,
    );
  });
});

describe('Edit HST pins the start pick (ADR 0040, story 38)', () => {
  it('keeps HST and the typed 1.29 when the Book changes to Home', async () => {
    const { dialog, user, amount } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(btn(dialog, 'Edit HST'));
    await refill(user, within(dialog).getByLabelText('HST Amount'), '1.29');
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    expect(btn(dialog, 'HST 14%')).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByLabelText('HST Amount')).toHaveValue('1.29');
  });
});
