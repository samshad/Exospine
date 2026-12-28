import {
  binnedLoanFacts,
  changedLoanRowAlone,
  checkRestore,
  type Entry,
  loanRowWithoutLoan,
  type LoanRestoreFacts,
  type RecentlyDeletedItem,
  type RestoreCheck,
  type RestoreContext,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { lostLinks } from './lost-links';
import { getBinItem, listAllBinItems } from './recently-deleted-repository';
import {
  nothingLeftToAsk,
  restoreContext,
  restoreStatements,
  type RestoreOutcome,
} from './recently-deleted-restore';
import { repairedItems } from './repaired-items';
import { updateBinItemStatement } from './recently-deleted-statements';
import {
  guardedRestoreStatements,
  isLedgerItem,
  type LoansAsRead,
  readLoansOf,
} from './restore-guards';
import { withinPlans } from './restore-plan-trim';
import { NO_ROWS, type RestoredRows, restoredRows } from './restored-rows';

/** `RestoredRows`: what the statements put back. */
interface Planned extends RestoredRows {
  statements: Statement[];
  outcome: RestoreOutcome;
}
export type LinkKind = 'budget' | 'goal' | 'loan';

/** What differs between the links: the check that asks, the bin item it names, the unlink (null: refused). */
const LINKS = {
  budget: {
    kind: 'budget-in-recently-deleted',
    binItemId: (check: RestoreCheck) =>
      check.kind === 'budget-in-recently-deleted' ? check.budgetItemId : null,
    unlinked: (entry: Entry): Entry | null => ({ ...entry, manualBudgetId: null }),
  },
  goal: {
    kind: 'goal-in-recently-deleted',
    binItemId: (check: RestoreCheck) =>
      check.kind === 'goal-in-recently-deleted' ? check.goalItemId : null,
    unlinked: (entry: Entry): Entry | null => ({ ...entry, goalId: null }),
  },
  loan: {
    kind: 'loan-in-recently-deleted',
    binItemId: (check: RestoreCheck) =>
      check.kind === 'loan-in-recently-deleted' ? check.loanItemId : null,
    // A row without its Loan is an ordinary Entry, not a Loan payment; refused when not a valid one.
    unlinked: (entry: Entry, ctx: RestoreContext): Entry | null => loanRowWithoutLoan(entry, ctx),
  },
} as const;

interface Found {
  item: RecentlyDeletedItem;
  check: RestoreCheck;
  bin: readonly RecentlyDeletedItem[];
  context: RestoreContext;
  loans: LoansAsRead;
}

async function findWithCheck(client: ReadClient, itemId: string): Promise<Found | null> {
  const found = await getBinItem(client, itemId);
  if (found === null) return null;
  const loans = await readLoansOf(client, [found]);
  const [item = found] = await repairedItems(client, [found]);
  const bin = await listAllBinItems(client);
  const context = await restoreContext(client, bin, [item]);
  return { item, check: checkRestore(item, context), bin, context, loans };
}

/** `item` comes back, with `linked` when that is restored too: both or neither. */
async function comesBack(
  client: ReadClient,
  item: RecentlyDeletedItem,
  now: UtcMillis,
  loans: LoansAsRead,
  linked?: RecentlyDeletedItem,
): Promise<Planned> {
  const { items, trims } = await withinPlans(client, [item], now, { linked });
  if (items.length === 0) return { statements: [], outcome: nothingLeftToAsk, ...NO_ROWS };
  const lost = await lostLinks(client, items, linked);
  return {
    statements: isLedgerItem(item)
      ? guardedRestoreStatements(items, now, { loans, linked, trims })
      : restoreStatements(item, now),
    outcome: { kind: 'restored', ...(lost && { lost }) },
    ...restoredRows(linked === undefined ? [item] : [item, linked]),
  };
}

/** A check that is not this link's choice: `ok` restores the Entry alone, the rest is refused. */
async function otherwise(client: ReadClient, found: Found, now: UtcMillis): Promise<Planned> {
  if (found.check.kind === 'ok') return comesBack(client, found.item, now, found.loans);
  return { statements: [], outcome: { kind: 'refused', check: found.check }, ...NO_ROWS };
}

/** What an answer writes: `open` when another choice follows; else the Entry comes back, with `linked`. */
interface Answer {
  linked?: RecentlyDeletedItem;
  open: Statement[];
}

/**
 * The answer is given; the check runs again on what is left (Budget first, then Goal, B26).
 * Another choice still open keeps the Entry in Recently Deleted and refuses with it, so the next
 * dialog follows. Any other refusal (a Loan restored with it cannot take it) writes nothing, so the
 * linked item stays too; otherwise the Entry comes back.
 */
async function settled(
  client: ReadClient,
  answered: RecentlyDeletedItem,
  answer: Answer,
  { bin, loans: loansAsRead }: Pick<Found, 'bin' | 'loans'>,
  now: UtcMillis,
  restoredLoan?: LoanRestoreFacts,
): Promise<Planned> {
  const context = await restoreContext(client, bin, [answered]);
  // A Loan restored in this same write is not live yet, so its facts come from the bin item.
  const loans = restoredLoan === undefined ? context.loans : [...context.loans, restoredLoan];
  const next = checkRestore(answered, { ...context, loans });
  if (Object.values(LINKS).some((link) => link.kind === next.kind)) {
    return { statements: answer.open, outcome: { kind: 'refused', check: next }, ...NO_ROWS };
  }
  if (next.kind !== 'ok') {
    // The other plan is in Recently Deleted with its Loan, so nothing waits that could be deleted first.
    const both =
      restoredLoan !== undefined && next.kind === 'loan-refused' && next.reason === 'other-plan';
    const check: RestoreCheck = both ? { kind: 'loan-refused', reason: 'other-plan-both' } : next;
    return { statements: [], outcome: { kind: 'refused', check }, ...NO_ROWS };
  }
  return comesBack(client, answered, now, loansAsRead, answer.linked);
}

/**
 * Restore both: the linked Budget or Goal (with its links) and the Entry, in one write, so both
 * come back or neither does; when it has left Recently Deleted since, the Entry comes back alone.
 * Without: the Entry comes back with that link cleared and the Budget or Goal stays in the bin.
 * A row whose live Loan changed currency or side comes back without it too, by the rule that offered it.
 */
export async function planLinkChoice(
  link: LinkKind,
  mode: 'with' | 'without',
  client: ReadClient,
  itemId: string,
  now: UtcMillis,
): Promise<Planned> {
  const found = await findWithCheck(client, itemId);
  if (found === null) return { statements: [], outcome: { kind: 'gone' }, ...NO_ROWS };
  const { item, check, bin } = found;
  const spec = LINKS[link];
  if (check.kind !== spec.kind) {
    const chosen = link === 'loan' && mode === 'without';
    const alone = chosen ? changedLoanRowAlone(item, check, found.context) : null;
    if (alone === null) return otherwise(client, found, now);
    const unlinked: RecentlyDeletedItem = { ...item, payload: { type: 'entry', entry: alone } };
    return comesBack(client, unlinked, now, found.loans);
  }
  if (mode === 'with') {
    const linked = bin.find((binned) => binned.id === spec.binItemId(check));
    if (linked === undefined) return otherwise(client, found, now);
    const answer = { linked, open: restoreStatements(linked, now) };
    const rest = { ...found, bin: bin.filter((binned) => binned.id !== linked.id) };
    const facts = linked.payload.type === 'loan' ? binnedLoanFacts(linked.payload) : undefined;
    return settled(client, item, answer, rest, now, facts);
  }
  if (item.payload.type !== 'entry') return otherwise(client, found, now);
  const entry = spec.unlinked(item.payload.entry, found.context);
  if (entry === null) {
    const check: RestoreCheck = { kind: 'loan-refused', reason: 'needs-loan' };
    return { statements: [], outcome: { kind: 'refused', check }, ...NO_ROWS };
  }
  const unlinked: RecentlyDeletedItem = { ...item, payload: { type: 'entry', entry } };
  const open = [updateBinItemStatement(unlinked, now)];
  return settled(client, unlinked, { open }, found, now);
}

type Plan = (client: ReadClient, itemId: string, now: UtcMillis) => Promise<Planned>;

/** Restore both: the Budget (with its limits and links) and the Entry. */
export const planRestoreWithBudget: Plan = (client, itemId, now) =>
  planLinkChoice('budget', 'with', client, itemId, now);

/** Restore without budget: the Entry comes back with its Manual link cleared. */
export const planRestoreWithoutBudget: Plan = (client, itemId, now) =>
  planLinkChoice('budget', 'without', client, itemId, now);

/** Restore both: the Goal (with its Scheduled Entries) and the Entry. */
export const planRestoreWithGoal: Plan = (client, itemId, now) =>
  planLinkChoice('goal', 'with', client, itemId, now);

/** Restore without goal: the Entry comes back with its Goal link cleared. */
export const planRestoreWithoutGoal: Plan = (client, itemId, now) =>
  planLinkChoice('goal', 'without', client, itemId, now);

/** Restore both: the Loan (with its first Principal row and Installments) and the Entry. */
export const planRestoreWithLoan: Plan = (client, itemId, now) =>
  planLinkChoice('loan', 'with', client, itemId, now);

/** Restore without loan: the Entry comes back as an ordinary Entry with its Loan link cleared. */
export const planRestoreWithoutLoan: Plan = (client, itemId, now) =>
  planLinkChoice('loan', 'without', client, itemId, now);
