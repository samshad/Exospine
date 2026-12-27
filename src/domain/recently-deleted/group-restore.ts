import type { Entry } from '../entries/entry';
import type { RecentlyDeletedItem } from './item';
import { checkRestore, type RestoreCheck, type RestoreContext } from './restore-check';
import { binnedLoanOf, loanRowWithoutLoan } from './restore-loan';
import { loanRowsRefused } from './restore-loan-group';
import { savedReportsFull } from '../reports/saved-report';

interface GroupRestorePlan {
  /** Items that come back as they are. */
  readonly restore: readonly RecentlyDeletedItem[];
  /** Items skipped because something stops them; they stay in Recently Deleted (ADR 0019). */
  readonly kept: readonly { readonly item: RecentlyDeletedItem; readonly check: RestoreCheck }[];
}

/** True when nothing stops `item` from coming back at once with `entry` as its row. */
const comesBackAs = (item: RecentlyDeletedItem, entry: Entry, ctx: RestoreContext): boolean =>
  checkRestore({ ...item, payload: { type: 'entry', entry } }, ctx).kind === 'ok';

/** The Loan row in `item` when only the rules of its live Loan can still stop it, else null. */
function loanRowToFit(item: RecentlyDeletedItem, ctx: RestoreContext): Entry | null {
  if (item.payload.type !== 'entry') return null;
  const { entry } = item.payload;
  if (entry.loanId === null || binnedLoanOf(ctx.bin, entry) !== undefined) return null;
  return comesBackAs(item, { ...entry, loanId: null }, ctx) ? entry : null;
}

/**
 * "Restore without loan" for a row that `check` refused because its Loan changed currency or side:
 * the row as an ordinary Entry, or null when that is not a choice. Only a row where money moved has
 * it: without its Loan a waiting Installment is a bill nobody owes, and a forgiven row an expense
 * that never happened. The row must be able to come back at once, with no other choice to make.
 */
export function changedLoanRowAlone(
  item: RecentlyDeletedItem,
  check: RestoreCheck,
  ctx: RestoreContext,
): Entry | null {
  if (check.kind !== 'loan-refused' || typeof check.reason === 'string') return null;
  if (item.payload.type !== 'entry') return null;
  const { entry } = item.payload;
  if (entry.status !== 'posted') return null;
  if (entry.kind !== 'loan-payment' && entry.kind !== 'loan-principal') return null;
  const alone = loanRowWithoutLoan(entry, ctx);
  return alone !== null && comesBackAs(item, alone, ctx) ? alone : null;
}

/**
 * Restore all: the items that are `ok` come back, every other one is skipped and counted.
 * A closed-Account Entry is skipped too: picking an Account is a choice for one item at a time.
 * The Saved Reports it restores count against the cap, so the group never passes it; its Loan rows
 * are checked together (`loanRowsRefused`), so they never pay more than is left.
 */
export function planGroupRestore(
  items: readonly RecentlyDeletedItem[],
  ctx: RestoreContext,
): GroupRestorePlan {
  const restore: RecentlyDeletedItem[] = [];
  const kept: { item: RecentlyDeletedItem; check: RestoreCheck }[] = [];
  let reports = ctx.savedReports.length;
  const loanRows = items.flatMap((item) => loanRowToFit(item, ctx) ?? []);
  const loanRowIds = new Set<string>(loanRows.map((row) => row.id));
  const refused = loanRowsRefused(loanRows, ctx.loans, 'restore');
  const checkInGroup = (item: RecentlyDeletedItem): RestoreCheck => {
    if (!loanRowIds.has(item.itemId)) return checkRestore(item, ctx);
    const reason = refused.get(item.itemId);
    return reason === undefined ? { kind: 'ok' } : { kind: 'loan-refused', reason };
  };
  for (const item of items) {
    const check = checkInGroup(item);
    if (check.kind === 'ok' && item.itemType === 'saved-report') {
      if (savedReportsFull(reports)) {
        kept.push({ item, check: { kind: 'saved-reports-full' } });
        continue;
      }
      reports += 1;
    }
    if (check.kind === 'ok') restore.push(item);
    else kept.push({ item, check });
  }
  return { restore, kept };
}
