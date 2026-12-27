/**
 * "Make it a tax payment" (#706): after every way a save can fail the window follows the stored row
 * again, and a period that no longer fits is not saved.
 */
import { heldPayments } from '@/components/domain/held-payments';
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode, EntryId, MinorUnits, TaxFilingId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';
import {
  button,
  BUTTON,
  CHANGED,
  closed,
  type ConvertApp,
  expense,
  FAILED,
  MADE,
  openConvert,
  top,
  UNDO_CHANGED,
} from './helpers/tax-convert';
import { filed, q3 } from './helpers/tax-filing-screen';
import { figure } from './helpers/tax-payment';
import { payment } from './helpers/tax-payment-editor';

let opened: ConvertApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inTop = () => within(top());
const sql = (text: string) => [{ sql: text, params: [] }];
const Q2 = filed('q2', '2026-04-01', '2026-06-30', { filedFigures: [figure(5000, 0)] });
const Q3_GONE = sql("DELETE FROM tax_filings WHERE id = 'q3'");
const TAX_OFF = sql("UPDATE synced_settings SET value = 'false' WHERE key = 'taxEnabled'");

async function openWindow(...args: Parameters<typeof openConvert>) {
  const app = await openConvert(...args);
  opened = app;
  await app.press(BUTTON);
  return app;
}

describe('the window after a save that failed (#706)', () => {
  it.each<[string, string, (app: ConvertApp) => Promise<unknown>]>([
    [
      'the entry changed since',
      CHANGED,
      async (app) => {
        await app.meanwhile(sql("UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'exp'"));
        await app.press('Save');
      },
    ],
    [
      'the period is gone',
      FAILED,
      async (app) => {
        await app.meanwhile(Q3_GONE);
        await app.press('Save');
      },
    ],
    [
      'the storage will never take it',
      FAILED,
      async (app) => {
        app.refuseForGood();
        await app.press('Save');
      },
    ],
  ])('follows the stored row when %s', async (_name, text, fail) => {
    const app = await openWindow(expense(), { seed: [Q2] });
    await fail(app);
    expect(await screen.findByText(text)).toBeVisible();
    expect(inTop().getByRole('button', { name: 'Save' })).toBeEnabled();
    await app.meanwhile(sql("UPDATE entries SET amount = 13000 WHERE id = 'exp'"));
    await app.lookAgain();
    expect(inTop().getByText('$130.00 CAD')).toBeVisible();
    // The editor of a tax payment opens for a row that became one elsewhere.
    await app.meanwhile(
      sql(
        "UPDATE entries SET kind = 'tax-settlement', tax_filing_id = 'q2', category_id = NULL WHERE id = 'exp'",
      ),
    );
    await app.lookAgain();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(inTop().queryByLabelText('Category')).toBeNull();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('follows it when a save that waited is refused for good', async () => {
    const app = await openWindow(expense());
    app.refuse();
    await app.press('Save');
    await inTop().findByText(KEPT_LINE);
    // The filing is held by now, but what the person saved stays in view.
    expect(inTop().getByRole('radio')).toBeChecked();
    app.refuseForGood();
    await app.retry();
    app.work();
    expect(inTop().getByRole('button', { name: 'Save' })).toBeEnabled();
    await app.meanwhile(sql("UPDATE entries SET amount = 13000 WHERE id = 'exp'"));
    await app.lookAgain();
    expect(inTop().getByText('$130.00 CAD')).toBeVisible();
    expect(await app.kind()).toBe('standard');
  });
});

describe('the choice of the period (#706)', () => {
  it('asks again when the picked period was unmarked meanwhile', async () => {
    const app = await openWindow(expense(), { seed: [Q2] });
    await app.user.click(inTop().getByRole('radio', { name: /Q2 2026/ }));
    await app.meanwhile(sql("DELETE FROM tax_filings WHERE id = 'q2'"));
    await app.lookAgain();
    // Q3 fits, but the person had picked another: nothing is picked for them.
    expect(inTop().getByRole('radio')).not.toBeChecked();
    await app.press('Save');
    expect(inTop().getByRole('alert')).toHaveTextContent('Choose a tax period');
    expect(await app.kind()).toBe('standard');
  });

  it('asks when the ticked period was paid meanwhile', async () => {
    const paid = payment({ id: 'paid' as EntryId, taxFilingId: 'q3' }, 12000);
    const app = await openWindow(expense());
    expect(inTop().getByRole('radio')).toBeChecked();
    await app.meanwhile(entrySeed([{ ...paid, accountId: expense().accountId }]));
    await app.lookAgain();
    expect(inTop().getByRole('radio')).not.toBeChecked();
    await app.press('Save');
    expect(inTop().getByRole('alert')).toHaveTextContent('Choose a tax period');
    expect(await app.kind()).toBe('standard');
  });

  it('ticks no period with a payment that waits', async () => {
    let settle: () => void = () => undefined;
    const waits = new Promise<void>((done) => {
      settle = done;
    });
    void heldPayments.hold(['q3' as TaxFilingId], waits);
    await openWindow(expense());
    expect(inTop().getByRole('radio')).not.toBeChecked();
    await act(async () => {
      settle();
      await waits;
    });
    await waitFor(() => {
      expect(inTop().getByRole('radio')).toBeChecked();
    });
  });

  it('ticks nothing before what is paid has been read', async () => {
    const app = await openConvert(expense());
    opened = app;
    app.slowReads('GROUP BY tax_filing_id', 400);
    await app.press(BUTTON);
    expect(inTop().getByRole('radio')).not.toBeChecked();
    await app.settle();
    await app.settle();
    await app.settle();
    expect(inTop().getByRole('radio')).toBeChecked();
  });
});

describe('tax switched off while the window is open (#706)', () => {
  it('closes the window and leaves the expense', async () => {
    const app = await openWindow(expense());
    await app.meanwhile(TAX_OFF);
    await app.lookAgain();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(button()).toBeNull();
    expect(inTop().getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(await app.kind()).toBe('standard');
  });

  it('still ends a save that waits', async () => {
    const app = await openWindow(expense());
    app.refuse();
    await app.press('Save');
    await app.meanwhile(TAX_OFF);
    await app.lookAgain();
    expect(inTop().getByRole('button', { name: 'Save' })).toBeDisabled();
    await app.mend();
    await closed();
    expect(await screen.findByText(MADE)).toBeVisible();
  });
});

describe('an Undo that another change overtakes (#706)', () => {
  it('says so and keeps the payment', async () => {
    const app = await openWindow(expense());
    await app.press('Save');
    await screen.findByText(MADE);
    app.changeBefore({ sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'exp'" });
    await app.undo();
    expect(await screen.findByText(UNDO_CHANGED)).toBeVisible();
    expect(await app.kind()).toBe('tax-settlement');
  });
});

describe('the decimals of the currency (#706)', () => {
  it.each([
    ['JPY', /5,000/, /12,000.* left/],
    ['KWD', /5\.000/, /12\.000.* left/],
  ])('%s', async (code, amount, left) => {
    const currency = code as CurrencyCode;
    const id = 'far' as AccountId;
    await openWindow(expense({ accountId: id, currency, amount: 5000 as MinorUnits }), {
      filed: false,
      seed: [
        accountStatement(testAccount({ id, name: 'Far', currency, sortOrder: 40 })),
        q3({ filedFigures: [figure(12000, 0, code)] }),
      ],
    });
    expect(inTop().getByText(amount)).toBeVisible();
    expect(inTop().getByRole('radio', { name: left })).toBeChecked();
  });
});
