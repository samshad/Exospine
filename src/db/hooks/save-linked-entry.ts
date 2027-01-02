import {
  isLoanWriteRefusal,
  type LoanActionRefusal,
  type LoanId,
  type LoanWriteRequest,
  utcMillis,
} from '@/domain';
import { lateChangeRefusalText } from '@/domain/loans/loan-pay-text';
import { deviceNow } from '@/shared/lib/device-clock';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import { type LinkedEntry, LoanWriteRefused, saveLinked } from '../repositories/loan-write-request';
import { linkedEditSteps, type SentEdit } from './linked-edit-steps';
import { saveKeys } from '../save/save-keys';
import type { Database } from '../startup/start-database';
import { landedPayments, planIfNotLanded } from './plan-if-not-landed';
import { landOrPlanAgain, planLoanAction } from './use-loan-actions';
import type { DidLand } from './with-attachments';
import { whyNotRecorded, writeUntilChecked } from './write-until-checked';

/** What is saved: a new Entry, or a stored one that is changed or gets its link. */
export type LinkedSave = Omit<LinkedEntry, 'pay'> & {
  readonly request: LoanWriteRequest;
  /** More requests than the one: the editor never asks for them, and they are refused. */
  readonly others: readonly LoanWriteRequest[];
  readonly edit: Omit<SentEdit, 'request'> | null;
  /** Takes the way to ask whether an edit landed; only an edit gives one. */
  readonly checkedWith?: ((didLand: DidLand) => void) | undefined;
};

/** One save on its way. */
interface Sent extends LinkedSave {
  readonly loanId: LoanId;
}

const keyOf = ({ entry }: Sent) => saveKeys.entry(entry.id);
const planNew = planLoanAction<Sent>(async (client, sent, env) => {
  const { request: pay } = sent;
  // The editor asks for one payment when it saves a new Entry, and for nothing else.
  if (pay.type !== 'loan-pay') throw new LoanWriteRefused('not-recorded');
  return saveLinked(client, { ...sent, pay }, env);
}, keyOf);
const NEW_ENTRY = { plan: planNew, check: landOrPlanAgain(planNew, planIfNotLanded) };

/** An edit has steps of its own: they remember on which row it was planned. */
function stepsOf({ request, edit }: LinkedSave) {
  if (edit === null) return { ...NEW_ENTRY, landed: undefined };
  const { save, ifNotLanded, landed } = linkedEditSteps({ ...edit, request });
  const plan = planLoanAction<Sent>(save, keyOf);
  return { plan, check: landOrPlanAgain(plan, ifNotLanded), landed };
}

/** Why a kept one was not written, as the person reads it later. */
function whyRefused({ edit }: LinkedSave, reason: LoanActionRefusal | 'not-recorded'): string {
  if (edit !== null) return lateChangeRefusalText(reason);
  return whyNotRecorded(reason);
}

/**
 * Saves an Entry linked to a Loan, new or stored, as a payment is saved: only while the Loan is as it was read,
 * else planned again with the amount the person typed, and never without its link. Throws
 * `LoanWriteRefused` when it was not written, and `UncheckedSaveError` when it was sent but could
 * not be checked. One the Save Tracker kept is waited for (`KeptPaymentError`).
 */
export async function saveLinkedEntry(
  database: Pick<Database, 'client' | 'tracker'>,
  linked: LinkedSave,
  refresh: () => Promise<unknown>,
): Promise<void> {
  const { client } = database;
  if (linked.others.length > 0) throw new LoanWriteRefused('not-recorded', linked.edit !== null);
  const { loanId } = linked.request;
  const { plan, check, landed } = stepsOf(linked);
  if (landed) linked.checkedWith?.(() => landed(client));
  const sent: Sent = { ...linked, loanId };
  const landedBefore = landedPayments(client, loanId);
  const first = await plan(client, sent, utcMillis(deviceNow()));
  const result = first.result.kind === 'done' ? { ...first.result, landedBefore } : first.result;
  const write = writeUntilChecked((end) =>
    end.kind === 'refused' ? whyRefused(linked, end.reason) : null,
  );
  try {
    const steps = { refresh, afterWrite: check };
    const end = await write(database, sent, { ...first, result }, steps);
    if (end.kind === 'done') return;
    const reason = isLoanWriteRefusal(end.reason) ? end.reason : 'not-recorded';
    throw new LoanWriteRefused(reason, linked.edit !== null);
  } catch (error) {
    // A refused edit too: the row may not be what the editor shows.
    if (error instanceof UncheckedSaveError || linked.edit !== null) void refresh();
    throw error;
  }
}
