import { totalAmountText, useFormatting } from '@/components/domain';
import { useAccounts, useBooks } from '@/db';
import {
  type LoanWithAmounts,
  useLoan,
  useLoanEditorRows,
  useLoanEntries,
  useLoanEntryCount,
  useLoanFault,
  useLoanHeroShows,
  useLoanRepairChoice,
} from '@/db/loans';
import {
  type CurrencyCode,
  loanAmountLocked,
  parseLoanId,
  startRowOnClosedAccount,
  type TotalAmount,
} from '@/domain';
import { useRowRun } from '@/shared/hooks/use-row-run';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import {
  type LoanDetailBody,
  loanDetailBody,
  ranOut,
  undatedLeft,
  waitingSum,
} from '../model/loan-detail';
import { loanFaultNotice, type LoanFaultNoticeText } from '../model/loan-fault-text';
import { type LoanRepairText, loanRepairText } from '../model/loan-repair-text';
import { type ItemLookup, useItemLookup } from './use-item-page';
import { useLinkedEntries } from './use-linked-entries';
import { useLoanArchive } from './use-loan-archive';
import { useLoanDelete } from './use-loan-delete';
import { useLoanRepairPress } from './use-loan-repair-press';

/** A Loan with its amounts, as the db reads it. */
export type LoanItem = LoanWithAmounts;

/** Finds the Loan named in the address; a bad, missing or binned one is "not found". */
export function useLoanLookup(rawId: string): ItemLookup<LoanItem> {
  return useItemLookup(rawId, parseLoanId, useLoan);
}

interface FaultShown {
  readonly notice: LoanFaultNoticeText | null;
  readonly repair: LoanRepairText | null;
}
const NO_FAULT: FaultShown = { notice: null, repair: null };

/**
 * What is stored wrong on the Loan, and the ways out that a press can write. No notice until all of
 * it is read, so it never shows other steps first; ways out that cannot be read leave its steps.
 */
function useFaultNotice(item: LoanItem, rows: ReturnType<typeof useLoanEditorRows>): FaultShown {
  const { findCurrency, settings } = useFormatting();
  const { loan } = item;
  const fault = useLoanFault(loan.id);
  const doubled = fault.data?.kind === 'doubled';
  const choice = useLoanRepairChoice(doubled ? loan.id : null);
  const accounts = useAccounts();
  if (!fault.isSuccess || !rows.isSuccess || !accounts.isSuccess || !fault.data) return NO_FAULT;
  // Null: the later of the two reads found the Loan whole.
  if (doubled && (choice.isPending || choice.data === null)) return NO_FAULT;
  const money = (amount: TotalAmount, code: CurrencyCode) =>
    totalAmountText(amount, findCurrency(code), { settings });
  const waiting = waitingSum(rows.data.waiting);
  const amountLocked = loanAmountLocked(loan, rows.data.first, accounts.data);
  const rowLocked = startRowOnClosedAccount(loan, rows.data.first, accounts.data);
  return {
    notice: loanFaultNotice(
      fault.data,
      { ...item, waiting, amountLocked, rowLocked },
      { findCurrency, money },
    ),
    repair:
      doubled && choice.data
        ? loanRepairText(choice.data, loan.installmentCount, (amount) =>
            money(amount, loan.currency),
          )
        : null,
  };
}

/** Container for one Loan's page: the hero, the ran-out banner and the linked Entries. */
export function useLoanPage(item: LoanItem) {
  const [shows, setShows] = useLoanHeroShows();
  const entries = useLoanEntries(item.loan.id);
  const count = useLoanEntryCount(item.loan.id);
  const rows = useLoanEditorRows(item.loan.id);
  const { notice: faultNotice, repair } = useFaultNotice(item, rows);
  const press = useLoanRepairPress(item.loan.id);
  const books = useBooks();
  const state = loadState([entries, rows]);
  const body: LoanDetailBody = useMemo(() => loanDetailBody(item, shows), [item, shows]);
  const list = useLinkedEntries(entries);
  const waiting = rows.data?.waiting.length ?? null;
  const runner = useRowRun();
  const archive = useLoanArchive(runner, item.loan);
  const remove = useLoanDelete(runner, item.loan, archive, {});
  return {
    archive,
    remove,
    ...state,
    body,
    ...list,
    count: count.data ?? null,
    books: books.data ?? [],
    // Off until the waiting Installments are read, so the banner never flashes.
    // The notice says what to do first, so it takes the place of the banner.
    ranOut: faultNotice === null && waiting !== null && ranOut(item, waiting),
    undated:
      faultNotice === null && rows.data
        ? undatedLeft(item, rows.data.waiting.length, waitingSum(rows.data.waiting))
        : null,
    faultNotice,
    repair: repair && { text: repair, saving: press.saving, onRemove: press.remove },
    onToggle: () => {
      void setShows(body.hero.toggleTo);
    },
  };
}
