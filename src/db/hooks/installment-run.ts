/** What a run of Installment payments (Pay all due, Auto-pay) is given and gives back. */
import type {
  BookScope,
  CivilDate,
  Entry,
  EntryId,
  LoanId,
  LoanStep,
  LoanUndo,
  ScheduleKind,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import type { OnHeldBack } from './pay-installment';

/** How a run of Installments stopped before its end. */
export interface RunStop {
  /** The first error: a failure, or a payment the Save Tracker kept. */
  readonly error: unknown;
  readonly kept: boolean;
  /** Some due Installments were not tried, or failed; a kept payment is not one of them. */
  readonly left: boolean;
}

/**
 * What a run shares with every other way to pay: `among` is asked before each payment, for the
 * Installments of these waiting rows that must not be paid now; `hold` takes each payment, so that
 * no other way pays its Loan until it is surely settled.
 */
export interface HeldInstallments {
  readonly among: (waiting: readonly Entry[]) => ReadonlySet<EntryId>;
  readonly hold: <T>(loanId: LoanId, write: Promise<T>) => Promise<T>;
  /** The rows the first pass was taken from; each later pass asks of the rows it read. */
  readonly waiting: readonly Entry[];
}

/** Installments to pay: the first pass, and how to ask for the next ones until none is due. */
export interface InstallmentRun {
  readonly steps: readonly LoanStep[];
  /** Left out of the whole run and in none of its counts: held at the press, so the caller counts them. */
  readonly skip?: ReadonlySet<EntryId>;
  /** What another write still holds. One found held during the run is left out and counts as refused. */
  readonly held?: HeldInstallments;
  readonly today: CivilDate;
  /** Which waiting rows the next passes read: the Book scope and last Due date of the page that asked. */
  readonly scope: BookScope;
  readonly dueBy: CivilDate;
  /** Dates each payment on its Due date (Auto-pay's "Mark as paid on original day"), else today. */
  readonly originalDay: boolean;
  readonly eligible: (kind: ScheduleKind | null) => boolean;
  /**
   * Auto-pay, where no person said an amount or a day: an Installment whose amount or Due date
   * changed since it was read stays waiting for a later run. It is not a refusal, so it is in no
   * count. Nobody saw a currency or side either, so the Loan is paid as it is. `waiting` are the
   * rows the first pass was taken from; each later pass asks of the rows it read.
   */
  readonly onlyAsRead?: { readonly waiting: readonly Entry[] };
  /** Hears of each payment that was not written, also after a kept save. */
  readonly onHeldBack?: OnHeldBack;
}

export interface InstallmentResult {
  readonly undos: readonly LoanUndo[];
  readonly refused: number;
  /** The run stopped at a payment that was saved but could not be checked; it is in no count. */
  readonly unchecked: boolean;
  /** The run ended at an error; `undos` holds what it wrote before. */
  readonly stopped?: RunStop;
}

/** The waiting rows a run's Installment passes read, with what says which of them are blocked. */
export async function readRun(client: ReadClient, { scope, dueBy }: InstallmentRun) {
  const [waiting, accounts, books, categories] = await Promise.all([
    listWaitingEntries(client, { scope, dueBy, kinds: null, accountId: null }),
    listAccounts(client),
    listBooks(client),
    listCategories(client),
  ]);
  return { waiting, accounts, books, categories };
}
