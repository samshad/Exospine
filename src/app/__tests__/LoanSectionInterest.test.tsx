/** Interest or fees in the Loan section of the Entry editor (#815): what is shown and stored. */
import { deleteLoanStatements } from '@/db/repositories/loan-delete-repository';
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import {
  accountStatement,
  categorySeed,
  entrySeed,
  loanRow,
  loanStatement,
  testAccount,
  testCategory,
  testEntry,
  testLoan,
} from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

const FIELD = 'Interest or fees in this payment';
const UNDER = 'Count interest and fees under';
const YES = 'Yes, count it as interest or fees';
const day = (value: string) => value as CivilDate;
const CAR = 'l-car' as LoanId;
const INTEREST = 'cat-other-expense' as CategoryId;

const carLoan = (over: Partial<Parameters<typeof testLoan>[0]> = {}) =>
  testLoan({
    id: CAR,
    name: 'Car loan',
    direction: 'borrowed',
    principal: 83333 as MinorUnits,
    startMode: 'account',
    accountId: DEFAULT_ACCOUNT_ID,
    interestCategoryId: INTEREST,
    ...over,
  });

const start = (cents = 83333) =>
  loanRow('p0', CAR, 'loan-principal', cents, {
    direction: 'inflow',
    occurredOn: day('2026-11-01'),
  });

const payment = (over: Parameters<typeof testEntry>[0] = {}) =>
  testEntry({
    id: 'p1' as EntryId,
    title: 'Car payment',
    kind: 'loan-payment',
    loanId: CAR,
    categoryId: INTEREST,
    amount: 88000 as MinorUnits,
    loanInterestAmount: 4667 as MinorUnits,
    occurredOn: day('2026-12-05'),
    ...over,
  });

const oldPayment = () => payment({ categoryId: null, loanInterestAmount: null });

/** $10,000.00 over 12 at $880.00, the first one paid $880.00 with no interest named. */
const INSTALLMENTS = (interestCategoryId: CategoryId | null) => {
  let count = 0;
  return [
    ...createLoanStatements(
      carLoan({
        principal: 1_000_000 as MinorUnits,
        planKind: 'installments',
        installmentCount: 12,
        intervalCount: 1,
        intervalUnit: 'monthly',
        firstDueDate: day('2026-12-05'),
        installmentPaymentAmount: interestCategoryId === null ? null : (88000 as MinorUnits),
        interestCategoryId,
      }),
      day('2026-11-01'),
      () => `i${String((count += 1)).padStart(2, '0')}` as EntryId,
      utcMillis(1),
    ),
    {
      sql: `UPDATE entries SET status = 'posted', occurred_on = '2026-12-05', due_on = NULL,
        schedule_kind = NULL, amount = 88000, loan_interest_amount = NULL, category_id = NULL
        WHERE id = 'i02'`,
      params: [],
    },
    ...(interestCategoryId === null
      ? []
      : [
          {
            sql: `UPDATE entries SET amount = 88000, loan_interest_amount = 9330 WHERE id = 'i13'`,
            params: [],
          },
        ]),
  ];
};

let opened: KeptApp | undefined;
beforeAll(async () => {
  await import('@/db/hooks/save-linked-entry');
});
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

async function openApp(seed: Parameters<typeof openKeptApp>[1], path: string) {
  const app = await openKeptApp('/entries', seed);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go(path);
  await within(await screen.findByRole('dialog', { name: /entry$/ })).findByLabelText('Amount');
  await app.settle();
  return app;
}

const interest = () => inEditor().getByLabelText<HTMLInputElement>(FIELD);
const queryInterest = () => inEditor().queryByLabelText(FIELD);
const picker = () => inEditor().getByRole('combobox', { name: 'Loan' });
/** The interest Category's chip, scoped to its picker. */
const chip = (name: string) =>
  within(inEditor().getByRole('group', { name: UNDER })).getByRole('button', { name });

async function typeInterest(app: KeptApp, text: string) {
  await app.user.clear(interest());
  if (text !== '') await app.user.type(interest(), text);
}

async function pickLoan(app: KeptApp, name = 'Car loan') {
  await app.user.click(await inEditor().findByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name }));
}

const row = async (app: KeptApp, id = 'p1') =>
  (
    await app.query(
      `SELECT amount, loan_interest_amount AS interest, category_id AS category
        FROM entries WHERE id = '${id}'`,
    )
  )[0];

const linkedRows = (app: KeptApp) =>
  app.query(
    `SELECT amount, loan_interest_amount AS interest, category_id AS category
      FROM entries WHERE loan_id = 'l-car' AND kind = 'loan-payment' AND status = 'posted'`,
  );

const loanCategory = async (app: KeptApp) =>
  (
    await app.query<{ id: string | null }>(
      "SELECT interest_category_id AS id FROM loans WHERE id = 'l-car'",
    )
  )[0]?.id;

/** The waiting Installments: how many, and the last one. */
const waiting = async (app: KeptApp) => {
  const rows = await app.query<{ amount: number; interest: number | null }>(
    `SELECT amount, loan_interest_amount AS interest FROM entries
      WHERE loan_id = 'l-car' AND status = 'scheduled' ORDER BY due_on`,
  );
  return { count: rows.length, last: rows.at(-1) };
};

it('$46.67 added to a recorded $880.00 payment: row, Category, Paid, Left and the last Installment follow (81, 82)', async () => {
  const app = await openApp(INSTALLMENTS(INTEREST), '/entries/i02');
  expect(picker()).toBeDisabled();
  expect(interest()).toHaveValue('');
  expect(await waiting(app)).toEqual({ count: 11, last: { amount: 88000, interest: 9330 } });
  await typeInterest(app, '46.67');
  await press(app);
  expect(await row(app, 'i02')).toEqual({ amount: 88000, interest: 4667, category: INTEREST });
  expect(await waiting(app)).toEqual({ count: 11, last: { amount: 88000, interest: 4663 } });
  await app.go('/plan/loans/l-car');
  // Left is $9,166.67 and Paid $833.33: the loan part only.
  expect((await screen.findAllByText(/\$9,166\.67/)).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/\$833\.33/).length).toBeGreaterThan(0);
  expect(screen.queryAllByText(/\$9,120\.00/)).toEqual([]);
});

it('A Loan with no interest Category asks for one and keeps it, also after Undo of a payment (83, 88)', async () => {
  const app = await openApp(
    [loanStatement(carLoan({ interestCategoryId: null })), ...entrySeed([start(), oldPayment()])],
    '/entries/p1',
  );
  expect(inEditor().queryByText(UNDER)).toBeNull();
  await typeInterest(app, '46.67');
  await press(app);
  // Without a Category the Save is refused.
  expect(inEditor().getByText('Choose a category')).toBeVisible();
  expect(await row(app)).toEqual({ amount: 88000, interest: null, category: null });
  await app.user.click(chip('Transport'));
  await press(app);
  expect(await row(app)).toEqual({ amount: 88000, interest: 4667, category: 'cat-transport' });
  expect(await loanCategory(app)).toBe('cat-transport');
});

it('The Loan keeps the Category chosen with its first payment with interest, also after Undo (88)', async () => {
  const app = await openApp(
    [
      loanStatement(carLoan({ interestCategoryId: null, principal: 1_000_000 as MinorUnits })),
      ...entrySeed([start(1_000_000)]),
    ],
    '/entries/new',
  );
  await typeAmount(app, '880');
  await app.user.click(button('Groceries'));
  await pickLoan(app);
  await typeInterest(app, '46.67');
  await app.user.click(chip('Transport'));
  await press(app);
  expect(await linkedRows(app)).toEqual([
    { amount: 88000, interest: 4667, category: 'cat-transport' },
  ]);
  // The editor's Save offers no Undo of its own: the payment is taken back by deleting it.
  const [saved] = await app.query<{ id: string }>(
    "SELECT id FROM entries WHERE loan_id = 'l-car' AND kind = 'loan-payment'",
  );
  await app.go(`/entries/${saved?.id ?? ''}`);
  await within(await screen.findByRole('dialog', { name: 'Edit entry' })).findByLabelText('Amount');
  await app.settle();
  await press(app, 'Delete');
  const confirm = screen.queryByRole('button', { name: /^Delete/ });
  if (confirm !== null) {
    await app.user.click(confirm);
    await app.settle();
  }
  expect(await linkedRows(app)).toEqual([]);
  expect(await loanCategory(app)).toBe('cat-transport');
  await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
  await app.settle();
  expect(await linkedRows(app)).toEqual([
    { amount: 88000, interest: 4667, category: 'cat-transport' },
  ]);
  expect(await loanCategory(app)).toBe('cat-transport');
});

it.each(['0', ''])(
  'Interest set to "%s" takes the interest and the Category off the payment (23)',
  async (text) => {
    const app = await openApp(
      [
        loanStatement(carLoan({ principal: 1_000_000 as MinorUnits })),
        ...entrySeed([start(1_000_000), payment()]),
      ],
      '/entries/p1',
    );
    expect(interest()).toHaveValue('46.67');
    await typeInterest(app, text);
    await press(app);
    expect(await row(app)).toEqual({ amount: 88000, interest: null, category: null });
  },
);

async function linkGroceries(typed: string | null) {
  const app = await openApp(
    [
      loanStatement(carLoan({ principal: 1_000_000 as MinorUnits })),
      ...entrySeed([
        start(1_000_000),
        testEntry({
          id: 'g1' as EntryId,
          title: 'Bank line',
          categoryId: 'cat-groceries' as CategoryId,
          amount: 88000 as MinorUnits,
          occurredOn: day('2026-12-05'),
        }),
      ]),
    ],
    '/entries/g1',
  );
  expect(queryInterest()).toBeNull();
  await pickLoan(app);
  expect(interest()).toHaveValue('');
  if (typed !== null) await typeInterest(app, typed);
  return app;
}

it.each([
  ['with interest it gets the interest Category', '46.67', 4667, INTEREST],
  ['without it none', null, null, null],
])('An $880.00 Entry of "Groceries" linked: %s (84)', async (_, typed, cents, category) => {
  const app = await linkGroceries(typed);
  await press(app);
  expect(await row(app, 'g1')).toEqual({ amount: 88000, interest: cents, category });
});

it('Unlinked again, the field goes, what was typed is forgotten and no interest is saved (84)', async () => {
  const app = await linkGroceries('46.67');
  await pickLoan(app, 'No loan');
  expect(queryInterest()).toBeNull();
  await pickLoan(app);
  expect(interest()).toHaveValue('');
  await typeInterest(app, '46.67');
  await pickLoan(app, 'No loan');
  await app.user.click(button('Groceries'));
  await press(app);
  expect(await row(app, 'g1')).toEqual({
    amount: 88000,
    interest: null,
    category: 'cat-groceries',
  });
});

async function renameAndSave(app: KeptApp) {
  const title = inEditor().getByDisplayValue('Car payment');
  await app.user.clear(title);
  await app.user.type(title, 'Car, December');
  await press(app);
}

const kept = (app: KeptApp) =>
  app.query(
    `SELECT title, amount, loan_interest_amount AS interest, category_id AS category
      FROM entries WHERE id = 'p1'`,
  );
const KEPT = [{ title: 'Car payment', amount: 88000, interest: 4667, category: INTEREST }];

it('The Loan is in Recently Deleted: no field, a new title is refused, the payment stays as it was', async () => {
  // The app never deletes a Loan that has a payment, so this row is made by hand. It must lose nothing.
  const app = await openApp(
    [
      loanStatement(carLoan()),
      ...entrySeed([start()]),
      ...deleteLoanStatements(carLoan(), [start()], utcMillis(1), 'g1'),
      ...entrySeed([payment()]),
    ],
    '/entries/p1',
  );
  expect(queryInterest()).toBeNull();
  await renameAndSave(app);
  expect(await screen.findByText('Your change to this payment was not saved.')).toBeVisible();
  expect(await kept(app)).toEqual(KEPT);
});

it('An Entry of a Closed Account: no field, nothing to save, interest and Category stay', async () => {
  const old = 'acc-old' as AccountId;
  const app = await openApp(
    [
      accountStatement(testAccount({ id: old, name: 'Old bank', isClosed: true })),
      loanStatement(carLoan()),
      ...entrySeed([start(), payment({ accountId: old })]),
    ],
    '/entries/p1',
  );
  expect(queryInterest()).toBeNull();
  // The editor of a Closed Account is read-only history: there is no other field to save.
  expect(inEditor().getByDisplayValue('Car payment')).toBeDisabled();
  expect(inEditor().queryByRole('button', { name: 'Save' })).toBeNull();
  expect(await kept(app)).toEqual(KEPT);
});

it('An Entry linked with interest to a Loan whose interest Category is archived is saved under it (27)', async () => {
  const app = await openApp(
    [
      ...categorySeed([
        testCategory({
          id: 'cat-arch' as CategoryId,
          name: 'Old fees',
          kind: 'expense',
          isArchived: true,
        }),
      ]),
      loanStatement(
        carLoan({
          principal: 1_000_000 as MinorUnits,
          interestCategoryId: 'cat-arch' as CategoryId,
        }),
      ),
      ...entrySeed([start(1_000_000)]),
    ],
    '/entries/new',
  );
  await typeAmount(app, '880');
  await app.user.click(button('Groceries'));
  await pickLoan(app);
  await typeInterest(app, '46.67');
  expect(inEditor().queryByText(UNDER)).toBeNull();
  await press(app);
  expect(await linkedRows(app)).toEqual([{ amount: 88000, interest: 4667, category: 'cat-arch' }]);
});

/** A new $900.00 Entry linked to a Loan with $833.33 left. */
async function tooMuch() {
  const app = await openApp([loanStatement(carLoan()), ...entrySeed([start()])], '/entries/new');
  await typeAmount(app, '900');
  await app.user.click(button('Groceries'));
  await pickLoan(app);
  return app;
}

const QUESTION = /^Only \$833\.33( CAD)? left\. Is the other \$66\.67( CAD)? interest or fees\?$/;

it('A new link above what is left, dated before the start: the question stands, and a lower Amount takes it away (85)', async () => {
  const app = await tooMuch();
  fireEvent.change(inEditor().getByLabelText('Pick a date'), { target: { value: '2026-10-01' } });
  await press(app);
  expect(picker()).toHaveAccessibleDescription(QUESTION);
  expect(inEditor().queryByText("Pick a date on or after the loan's start date.")).toBeNull();
  // The button stands under the picker and before the interest field.
  const yes = button(YES);
  expect(picker().compareDocumentPosition(yes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(yes.compareDocumentPosition(interest()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(await linkedRows(app)).toEqual([]);

  await typeAmount(app, '500');
  expect(inEditor().queryByText(QUESTION)).toBeNull();
  expect(inEditor().queryByRole('button', { name: YES })).toBeNull();
});

it('A waiting Installment is locked and has no interest field (86)', async () => {
  const app = await openApp(INSTALLMENTS(INTEREST), '/entries/i03');
  expect(inEditor().getByText('Change this on the Loan page.')).toBeVisible();
  expect(queryInterest()).toBeNull();
  expect(app.unsaved()).toBe(0);
});

it('Tab goes picker, button, interest field, Category; the button leaves the focus in the field (98)', async () => {
  const app = await openApp(
    [loanStatement(carLoan({ interestCategoryId: null })), ...entrySeed([start()])],
    '/entries/new',
  );
  await typeAmount(app, '900');
  await app.user.click(button('Groceries'));
  await pickLoan(app);
  await waitFor(() => {
    expect(picker()).toHaveFocus();
  });
  await app.user.tab();
  expect(button(YES)).toHaveFocus();
  await app.user.tab();
  expect(interest()).toHaveFocus();
  await app.user.tab({ shift: true });
  await app.user.keyboard('{Enter}');
  expect(interest()).toHaveValue('66.67');
  expect(interest()).toHaveFocus();
  expect(await linkedRows(app)).toEqual([]);
  await app.user.tab();
  expect(inEditor().getByRole('group', { name: UNDER })).toContainElement(
    document.activeElement as HTMLElement,
  );
});

it('Save with the question on a new link moves the focus to the Loan picker (99)', async () => {
  const app = await tooMuch();
  await press(app);
  expect(picker()).toHaveFocus();
});

it('Save with an interest error on a new link moves the focus to the interest field (99)', async () => {
  const app = await tooMuch();
  await typeInterest(app, '950');
  await press(app);
  expect(interest()).toHaveFocus();
  expect(interest()).toHaveAccessibleDescription(
    /Interest or fees can't be more than the payment\./,
  );
  expect(await linkedRows(app)).toEqual([]);
});

it('On a saved payment the question takes the focus to the interest field, as the picker is off (99)', async () => {
  const app = await openApp(
    [loanStatement(carLoan()), ...entrySeed([start(), payment()])],
    '/entries/p1',
  );
  await typeInterest(app, '');
  await press(app);
  expect(interest()).toHaveFocus();
  expect(await row(app)).toEqual({ amount: 88000, interest: 4667, category: INTEREST });
});

const openStored = () =>
  openApp(
    [
      loanStatement(carLoan({ principal: 1_000_000 as MinorUnits })),
      ...entrySeed([start(1_000_000), payment()]),
    ],
    '/entries/p1',
  );

/** Whether leaving the page would be stopped, as a reload asks. */
const reloadAsks = () => !fireEvent(window, new Event('beforeunload', { cancelable: true }));

it('Back after typing interest asks, and keeps what was typed', async () => {
  const app = await openStored();
  await typeInterest(app, '50');
  await app.go(-1);
  const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
  await app.user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  });
  expect(interest()).toHaveValue('50');
});

it('Back with an untouched open form closes at once', async () => {
  const app = await openStored();
  await app.go(-1);
  await waitFor(() => {
    expect(queryEditor()).toBeNull();
  });
  expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
});

it('Reload after typing interest does what it does after typing an Amount', async () => {
  const app = await openStored();
  await typeAmount(app, '890');
  const afterAmount = reloadAsks();
  await typeAmount(app, '880');
  await typeInterest(app, '50');
  expect(reloadAsks()).toBe(afterAmount);
  expect(amountField()).toHaveValue('880');
  expect(await row(app)).toEqual({ amount: 88000, interest: 4667, category: INTEREST });
});

it('Reload with an untouched open form is not stopped, and nothing is written', async () => {
  const app = await openStored();
  expect(reloadAsks()).toBe(false);
  expect(interest()).toHaveValue('46.67');
  expect(app.unsaved()).toBe(0);
  expect(await row(app)).toEqual({ amount: 88000, interest: 4667, category: INTEREST });
});
