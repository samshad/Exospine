/** "Make it a tax payment" (#706): what is asked on the way, the list, Undo and the keyboard. */
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import {
  button,
  BUTTON,
  closed,
  type ConvertApp,
  expense,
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

async function open(...args: Parameters<typeof openConvert>) {
  opened = await openConvert(...args);
  return opened;
}

const Q2 = filed('q2', '2026-04-01', '2026-06-30', { filedFigures: [figure(20000, 0)] });
const inTop = () => within(top());

describe('the filed-return question (#706)', () => {
  it('"Go back" leaves window and row, "Save anyway" stores it', async () => {
    const app = await open(expense({ occurredOn: '2026-08-10' as never }), { seed: [Q2] });
    await app.press(BUTTON);
    await app.user.click(inTop().getByRole('radio', { name: /Q2 2026/ }));
    await app.press('Save');
    expect(screen.getByText('Change a filed return?')).toBeVisible();
    await app.press('Go back');
    expect(inTop().getByRole('radio', { name: /Q2 2026/ })).toBeChecked();
    expect(inTop().getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(await app.kind()).toBe('standard');
    // The window follows the row again.
    await app.meanwhile([
      { sql: "UPDATE entries SET amount = 13000 WHERE id = 'exp'", params: [] },
    ]);
    await app.lookAgain();
    expect(inTop().getByText('$130.00 CAD')).toBeVisible();
    await app.press('Save');
    await app.press('Save anyway');
    await closed();
    expect(await app.row()).toMatchObject({ kind: 'tax-settlement', tax_filing_id: 'q2' });
  });
});

describe('a business expense with tax (#706)', () => {
  it('shows the list once its tax is "No tax" and saved', async () => {
    const app = await open(expense({ taxLabel: 'GST', taxAmount: 500 as MinorUnits }));
    await app.press(BUTTON);
    expect(inTop().queryByRole('radio')).toBeNull();
    await app.press('Close');
    await app.press('No tax');
    await app.press('Save');
    await closed();
    await app.go('/entries/exp');
    await screen.findByRole('dialog');
    await app.settle();
    await app.press(BUTTON);
    expect(inTop().getByRole('radio', { name: /Q3 2026/ })).toBeChecked();
  });
});

describe('the list of periods (#706)', () => {
  it('names the Book and, per currency, what was paid and what is left', async () => {
    const usd = accountStatement(
      testAccount({
        id: 'usd' as AccountId,
        name: 'US',
        currency: 'USD' as CurrencyCode,
        sortOrder: 30,
      }),
    );
    const app = await open(expense(), {
      filed: false,
      seed: [
        usd,
        q3({ filedFigures: [figure(15000, 0), figure(9000, 0, 'USD')] }),
        filed('q2', '2026-04-01', '2026-06-30', {
          bookId: 'shop' as never,
          filedFigures: [figure(20000, 0)],
        }),
        ...entrySeed([
          payment(
            { id: 'paid' as EntryId, accountId: 'sav' as AccountId, taxFilingId: 'q2' },
            5000,
          ),
        ]),
        accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 31 })),
      ],
    });
    await app.press(BUTTON);
    const [newest, older] = inTop().getAllByRole('radio');
    expect(newest).toHaveAccessibleName(
      /^Q3 2026\s*All business Books\s*\$150\.00 CAD left\s*\$90\.00 USD left$/,
    );
    expect(older).toHaveAccessibleName(/^Q2 2026\s*Shop\s*Paid \$50\.00 CAD, \$150\.00 CAD left$/);
  });
});

describe('an imported expense (#706)', () => {
  it('goes from the press to "Paid" on the Tax page, and Undo takes it off', async () => {
    const app = await open(expense(), { path: '/settings/data-backup/import' });
    const csv = [
      'id,account,amount,currency,date,kind,direction,status,title',
      'bank1,Business Chequing,-45.00,CAD,2026-11-03,standard,outflow,posted,CRA payment',
    ].join('\n');
    await app.user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File([csv], 'bank.csv', { type: 'text/csv' }),
    );
    const next = screen.queryByRole('button', { name: 'Continue to Import Check' });
    if (next !== null) await app.user.click(next);
    await screen.findByRole('heading', { name: 'Import Check' });
    await app.user.click(await screen.findByRole('button', { name: 'Confirm Import' }));
    await screen.findByRole('heading', { name: 'Import Complete' });
    const stored = await app.query<{ id: string }>(
      "SELECT id FROM entries WHERE title = 'CRA payment'",
      [],
    );
    await app.go(`/entries/${stored[0]?.id ?? ''}`);
    await screen.findByRole('dialog');
    await app.settle();
    await app.make();
    expect(await screen.findByText(MADE)).toBeVisible();
    await app.go('/reports/tax?period=2026-Q3&book=all');
    await app.settle();
    expect(await screen.findByText('Paid $45.00 CAD, $75.00 CAD left')).toBeVisible();
    await app.undo();
    expect(screen.queryByText(/^Paid \$45/)).toBeNull();
  });
});

describe('Undo (#706)', () => {
  it.each([
    ['the payment was edited since', 'UPDATE entries SET updated_at = updated_at + 1'],
    ['its Category is gone', "DELETE FROM categories WHERE id = 'food'"],
  ])('is refused when %s', async (_name, sql) => {
    const app = await open(expense());
    await app.make();
    await app.meanwhile([{ sql, params: [] }]);
    await app.undo();
    expect(await screen.findByText(UNDO_CHANGED)).toBeVisible();
    expect(await app.kind()).toBe('tax-settlement');
  });

  it('brings the expense back when its period was unmarked since', async () => {
    const app = await open(expense());
    await app.make();
    await app.meanwhile([{ sql: "DELETE FROM tax_filings WHERE id = 'q3'", params: [] }]);
    await app.undo();
    expect(await app.row()).toMatchObject({ kind: 'standard', tax_filing_id: null });
  });

  it.each([
    [
      'refused by storage',
      (app: ConvertApp) => {
        app.refuse();
      },
    ],
    [
      'whose answer is lost',
      (app: ConvertApp) => {
        app.loseAnswer();
      },
    ],
  ])('stores the old row once when %s', async (_name, fault) => {
    const app = await open(expense());
    await app.make();
    fault(app);
    await app.undo();
    await app.mend();
    expect(await app.row()).toMatchObject({ kind: 'standard', category_id: 'food' });
    expect(screen.queryByText(UNDO_CHANGED)).toBeNull();
  });
});

describe('keyboard (#706)', () => {
  it('goes into the window, and Cancel and Escape go back to the button', async () => {
    const app = await open(expense());
    await app.press(BUTTON);
    expect(inTop().getByRole('group', { name: 'Tax period' })).toContainElement(
      document.activeElement as HTMLElement,
    );
    await app.press('Cancel');
    expect(button()).toHaveFocus();
    await app.press(BUTTON);
    await app.user.keyboard('{Escape}');
    await app.settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(button()).toHaveFocus();
  });
});
