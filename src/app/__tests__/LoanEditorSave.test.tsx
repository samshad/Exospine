import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bookSeed, testBook } from '@/db/testing';
import { type BookId, HOME_BOOK_ID } from '@/domain';
import { useBookScopeStore } from '../state/book-scope-store';
import { dialog, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const save = () => screen.getByRole('button', { name: /^Save$/ });

describe('Loan editor create (stories 75, 76)', () => {
  it('opens New loan with the name focused and Save disabled', async () => {
    openLoanEditor('/plan/loans/new');
    expect(await dialog('New loan')).toBeVisible();
    expect(await screen.findByLabelText('Loan name')).toHaveFocus();
    expect(save()).toBeDisabled();
    for (const name of ['Delete', 'Archive', 'Restore']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('creates a No-account Installments Loan: Principal plus Installments in one write', async () => {
    const { user, rows, loans } = openLoanEditor('/plan/loans/new');
    await dialog('New loan');
    await user.type(await screen.findByLabelText('Loan name'), 'Bike');
    await user.type(screen.getByLabelText('Loan amount'), '1200');
    await user.click(
      screen.getByRole('radio', { name: 'Not from my accounts (e.g. I paid their bill)' }),
    );
    await user.click(screen.getByRole('button', { name: 'Repayments' }));
    await user.click(screen.getByRole('radio', { name: 'Installments' }));
    await user.click(screen.getByRole('button', { name: '12 months' }));
    expect(screen.getByTestId('installment-preview')).toHaveTextContent('12 installments of');
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New loan' })).toBeNull();
    });
    await waitFor(async () => {
      expect(await loans()).toHaveLength(1);
      const all = await rows();
      expect(all.filter((r) => r.kind === 'loan-principal')).toHaveLength(1);
      expect(all.filter((r) => r.status === 'scheduled')).toHaveLength(12);
    });
  });
});

describe('Loan editor save (stories 61 to 76)', () => {
  it('opens a saved Loan filled in and saves a new name through saveLoan', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', savedLoan());
    await dialog('Edit loan');
    const name = await screen.findByDisplayValue('Loan to Sam');
    await user.clear(name);
    await user.type(name, 'Loan to Alex');
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(async () => {
      expect((await loans())[0]?.name).toBe('Loan to Alex');
    });
  });

  it('blocks a save the domain rejects: no write, the field says why', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan({ planKind: 'flexible', targetDate: '2027-06-01' as never }),
    ]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    await user.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.change(screen.getByLabelText('Target date'), { target: { value: '2026-11-01' } });
    expect(await screen.findByText('The target date is before the start date')).toBeVisible();
    expect(save()).toBeDisabled();
    await user.click(save());
    await user.type(screen.getByLabelText('Loan name'), '{Enter}');
    expect((await loans())[0]?.target_date).toBe('2027-06-01');
  });

  const planFrom = (firstDueDate: string) =>
    savedLoan({
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: firstDueDate as never,
    });

  it('blocks a Start date moved past the First due date, and stores nothing', async () => {
    const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', planFrom('2027-01-10'));
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    const before = await rows();
    await user.click(screen.getByRole('button', { name: 'More options' }));
    const start = within(screen.getByRole('group', { name: 'Start date' }));
    fireEvent.change(start.getByLabelText('Pick a date'), { target: { value: '2027-01-11' } });
    const firstDue = within(screen.getByRole('group', { name: 'First due date' }));
    expect(firstDue.getByLabelText('Pick a date')).toHaveAccessibleDescription(
      'The first due date is before the start date',
    );
    expect(save()).toBeDisabled();
    await user.type(screen.getByLabelText('Loan name'), '{Enter}');
    expect(await rows()).toEqual(before);
  });

  it('saves a new name on a Loan already saved with its First due date before the Start', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', planFrom('2026-11-20'));
    await dialog('Edit loan');
    const name = await screen.findByDisplayValue('Loan to Sam');
    await user.type(name, ', car');
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(async () => {
      expect((await loans())[0]?.name).toBe('Loan to Sam, car');
    });
  });
});

describe('Loan editor with an archived Book', () => {
  const SHOP = 'shop' as BookId;
  const archivedShop = [
    ...bookSeed([testBook({ id: SHOP, name: 'Shop' })]),
    { sql: "UPDATE books SET is_archived = 1 WHERE id = 'shop'" },
  ];
  const book = () => screen.getByRole('combobox', { name: 'Book' });

  it('changes a Loan that is in it, and the Loan stays there', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...archivedShop,
      ...savedLoan({ bookId: SHOP }),
    ]);
    await dialog('Edit loan');
    const name = await screen.findByDisplayValue('Loan to Sam');
    expect(book()).toHaveTextContent('Shop · Archived');
    await user.type(name, ' Jr');
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(async () => {
      expect((await loans())[0]).toMatchObject({ name: 'Loan to Sam Jr', book_id: 'shop' });
    });
  });

  it('starts a new Loan in an active Book and does not offer the archived one', async () => {
    const { user } = openLoanEditor('/plan/loans/new', [
      ...archivedShop,
      ...bookSeed([testBook({ id: 'biz' as BookId, name: 'Biz' })]),
    ]);
    await dialog('New loan');
    await waitFor(() => {
      expect(book()).toHaveTextContent('Home');
    });
    await user.click(book());
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Home',
      'Biz',
    ]);
  });
});

describe('Loan editor Book (follows the viewed Book)', () => {
  const BIZ = 'biz' as BookId;
  afterEach(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });

  it.each([
    ['Business viewed', { kind: 'all-except', bookId: HOME_BOOK_ID } as const, 'biz'],
    ['all Books viewed', { kind: 'all' } as const, 'home'],
  ])('a new Loan goes in the Book it was started from (%s)', async (_, scope, expected) => {
    const { user, loans } = openLoanEditor(
      '/plan/loans/new',
      bookSeed([testBook({ id: BIZ, name: 'Biz', kind: 'business' })]),
    );
    await dialog('New loan');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
      useBookScopeStore.setState({ scope });
    });
    await user.type(await screen.findByLabelText('Loan name'), 'Van');
    await user.type(screen.getByLabelText('Loan amount'), '900');
    await user.click(
      screen.getByRole('radio', { name: 'Not from my accounts (e.g. I paid their bill)' }),
    );
    await user.click(screen.getByRole('button', { name: 'Repayments' }));
    await user.click(save());
    await waitFor(async () => {
      expect((await loans())[0]?.book_id).toBe(expected);
    });
  });
});

describe('Loan editor discard and load failure (stories 73, 74)', () => {
  it('asks before discarding unsaved changes', async () => {
    const { user } = openLoanEditor('/plan/loans/new');
    await dialog('New loan');
    await user.type(await screen.findByLabelText('Loan name'), 'Bike');
    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(await screen.findByText('You have unsaved changes in this loan.')).toBeVisible();
  });

  it('closes without asking when nothing changed', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1/edit', savedLoan());
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(screen.queryByText('You have unsaved changes in this loan.')).toBeNull();
  });

  it('says it could not read an unknown Loan, with Close', async () => {
    openLoanEditor('/plan/loans/nope/edit');
    expect(
      await screen.findByText(
        "Couldn't read this loan's details. Close the editor and open it again.",
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
  });

  it('keeps the dialog on a failed write and says so', async () => {
    const { c, user } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(),
      ...paymentSeed(1000),
    ]);
    await dialog('Edit loan');
    const name = await screen.findByDisplayValue('Loan to Sam');
    await user.type(name, ' 2');
    c.stop();
    await user.click(save());
    expect(
      await screen.findByText("Couldn't save Loan to Sam 2. Nothing was changed."),
    ).toBeVisible();
  });
});
