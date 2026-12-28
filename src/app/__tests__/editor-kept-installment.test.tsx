/** Mark paid on a waiting Installment in the real editor, while its payment is kept: what is stored and what is said. */
import type { Statement } from '@/db';
import { installmentInterestStatements } from '@/db/testing';
import {
  lateRefusalText,
  PAYMENT_ALREADY_PAID_TEXT,
  PAYMENT_NOT_RECORDED_TEXT,
  PAYMENT_RECORDED_TEXT,
  PAYMENT_UNCHECKED_TEXT,
} from '@/domain/loans/loan-pay-text';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { editedElsewhere, paidElsewhere } from './helpers/installment-elsewhere';
import { installmentLoanSeed } from './helpers/installment-seed';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { button, inEditor, type KeptApp, press, queryEditor } from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

const NOT_OPENED = 'Could not open the entry. Try again.';
/** Only 100.00 was borrowed after all: less than the Installment. */
const LESS_LEFT: Statement = {
  sql: "UPDATE entries SET amount = 10000, updated_at = updated_at + 1 WHERE id = 'i1'",
};

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

async function openInstallment(app: KeptApp) {
  await app.go('/entries/i2');
  await within(await screen.findByRole('dialog', { name: 'Edit entry' })).findByLabelText('Amount');
  await app.settle();
}

/** The editor of the Installment `i2`, over the Entries page, ready to be paid from Cash. */
async function open(more: Statement[] = []) {
  const app = await openKeptApp('/entries', [...installmentLoanSeed(), ...more]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await openInstallment(app);
  await app.user.click(inEditor().getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /Cash/ }));
  return app;
}

/** Mark paid was pressed and the payment is kept. */
async function openKept() {
  const app = await open();
  app.refuse();
  await press(app, 'Mark paid');
  return app;
}

async function leave(app: KeptApp) {
  await app.user.click(button('Close'));
  await app.settle();
  expect(queryEditor()).toBeNull();
}

/** It says that the payment waits, nothing in it writes, and it can be left. */
async function expectWaiting() {
  expect(await inEditor().findByText(KEPT_LINE)).toBeVisible();
  expect(button('Mark paid')).toBeDisabled();
  expect(button('Close')).toBeEnabled();
}

const reader = (app: KeptApp) => ({ query: app.query });

/** Every text about a payment that stands on the screen, and how often. */
const said = () =>
  Object.fromEntries(
    [
      PAYMENT_RECORDED_TEXT,
      PAYMENT_ALREADY_PAID_TEXT,
      PAYMENT_NOT_RECORDED_TEXT,
      PAYMENT_UNCHECKED_TEXT,
      lateRefusalText('above-remaining'),
      NOT_OPENED,
    ]
      .map((text) => [text, screen.queryAllByText(text).length] as const)
      .filter(([, count]) => count > 0),
  );

const paid = async (app: KeptApp) =>
  (
    await app.query<{ amount: number }>(
      "SELECT amount FROM entries WHERE loan_id = 'l1' AND status = 'posted' AND id <> 'i1'",
    )
  ).map((row) => row.amount);

/** Whether the failure text stood on the page at any moment from here on, however short. */
function watchNotOpened() {
  let seen = false;
  const look = () => {
    seen ||= document.body.textContent.includes(NOT_OPENED);
  };
  const observer = new MutationObserver(look);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => {
    look();
    observer.disconnect();
    return seen;
  };
}

const nothingUnsaved = (app: KeptApp) => {
  expect(app.unsaved()).toBe(0);
  expect(app.unsavedAtNextStart()).toBe('0');
};

describe('Mark paid on an Installment whose payment is kept', () => {
  it('never shows that the entry could not be opened, from the press until it is closed', async () => {
    const app = await open();
    const notOpened = watchNotOpened();
    app.refuse();
    await press(app, 'Mark paid');
    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(notOpened()).toBe(false);
  });

  it('shows no such text with working storage either', async () => {
    const app = await open();
    const notOpened = watchNotOpened();
    await press(app, 'Mark paid');
    expect(queryEditor()).toBeNull();
    expect(notOpened()).toBe(false);
  });

  it('paid in another tab: never shows that the entry could not be opened', async () => {
    const app = await openKept();
    const notOpened = watchNotOpened();
    await app.meanwhile(await paidElsewhere(reader(app), 'i2'));
    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(notOpened()).toBe(false);
  });

  it('locks the editor and says that it waits, then closes and says once that it is recorded', async () => {
    const app = await openKept();
    await expectWaiting();
    expect(inEditor().getByRole('combobox', { name: 'Account' })).toBeDisabled();
    expect(said()).toEqual({});

    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(said()).toEqual({ [PAYMENT_RECORDED_TEXT]: 1 });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(await paid(app)).toEqual([25000]);
    nothingUnsaved(app);
  });

  it('says it once when the editor was left before', async () => {
    const app = await openKept();
    await leave(app);
    await app.mend();
    expect(said()).toEqual({ [PAYMENT_RECORDED_TEXT]: 1 });
    expect(await paid(app)).toEqual([25000]);
  });

  it('is locked in the same editor opened again', async () => {
    const app = await openKept();
    await leave(app);
    await openInstallment(app);
    await expectWaiting();
    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(said()).toEqual({ [PAYMENT_RECORDED_TEXT]: 1 });
    expect(await paid(app)).toEqual([25000]);
    nothingUnsaved(app);
  });

  it('pays once when it was stored and only the answer was lost', async () => {
    const app = await open();
    app.loseAnswer();
    await press(app, 'Mark paid');
    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(said()).toEqual({ [PAYMENT_RECORDED_TEXT]: 1 });
    expect(await paid(app)).toEqual([25000]);
  });

  it('says nothing before the check after the write has answered', async () => {
    const app = await openKept();
    app.failNext(1);
    await app.mend();
    expect(await paid(app)).toEqual([25000]);
    expect(said()).toEqual({});
    expect(button('Mark paid')).toBeDisabled();
    await waitFor(() => {
      expect(said()).toEqual({ [PAYMENT_RECORDED_TEXT]: 1 });
      expect(queryEditor()).toBeNull();
    });
  });
});

describe('Mark paid on an Installment with interest', () => {
  it('stores the interest and its Category with the payment (#800)', async () => {
    const app = await open(installmentInterestStatements('l1', 'i2'));
    await press(app, 'Mark paid');
    expect(queryEditor()).toBeNull();
    expect(
      await app.query(
        "SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries WHERE loan_id = 'l1' AND status = 'posted' AND id <> 'i1'",
      ),
    ).toEqual([{ amount: 29667, interest: 4667, category: 'cat-other-expense' }]);
  });
});

const WHERE = [
  ['open', () => Promise.resolve()],
  ['left', leave],
] as const;

describe.each(WHERE)('A kept payment that is not written, its editor %s', (where, go) => {
  it('paid in another tab: closes and says only that', async () => {
    const app = await openKept();
    await go(app);
    await app.meanwhile(await paidElsewhere(reader(app), 'i2'));
    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(said()).toEqual({ [PAYMENT_ALREADY_PAID_TEXT]: 1 });
    expect(await paid(app)).toEqual([25000]);
    nothingUnsaved(app);
  });

  it('its Loan got other Installments: closes and says that it was not recorded', async () => {
    const app = await openKept();
    await go(app);
    await app.meanwhile(await editedElsewhere(reader(app)));
    await app.mend();
    expect(queryEditor()).toBeNull();
    expect(said()).toEqual({ [PAYMENT_NOT_RECORDED_TEXT]: 1 });
    expect(await paid(app)).toEqual([]);
    nothingUnsaved(app);
  });

  it('more than what is left: the reason once, and an open editor is on with what was typed', async () => {
    const app = await open();
    app.refuse();
    await press(app, 'Mark paid');
    await go(app);
    await app.meanwhile([LESS_LEFT]);
    await app.mend();
    expect(said()).toEqual({ [lateRefusalText('above-remaining')]: 1 });
    expect(await paid(app)).toEqual([]);
    nothingUnsaved(app);
    if (where === 'left') return;
    expect(inEditor().getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    expect(button('Mark paid')).toBeEnabled();
  });
});

describe.each(WHERE)('A kept payment that cannot be checked, its editor %s', (_where, go) => {
  const unchecked = async (app: KeptApp) => {
    await waitFor(
      () => {
        expect(said()).toEqual({ [PAYMENT_UNCHECKED_TEXT]: 1 });
      },
      { timeout: 4000 },
    );
    await app.settle();
    expect(queryEditor()).toBeNull();
  };

  it('closes, says so once, and says nothing more when it was stored', async () => {
    const app = await openKept();
    await go(app);
    app.failNext(3);
    await app.mend();
    await unchecked(app);
    await app.finish();
    await app.settle();
    expect(said()).toEqual({ [PAYMENT_UNCHECKED_TEXT]: 1 });
    expect(await paid(app)).toEqual([25000]);
  });

  it('says once more when it turns out not to be stored, and never writes it', async () => {
    const app = await openKept();
    await go(app);
    await app.meanwhile(await paidElsewhere(reader(app), 'i2'));
    app.failNext(3);
    await app.mend();
    await unchecked(app);
    await app.finish();
    await app.settle();
    expect(said()).toEqual({ [PAYMENT_UNCHECKED_TEXT]: 1, [PAYMENT_NOT_RECORDED_TEXT]: 1 });
    expect(await paid(app)).toEqual([25000]);
  });
});
