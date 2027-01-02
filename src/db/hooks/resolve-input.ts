/** What Mark paid and Skip take and give, and the Attachments that Mark paid from the editor adds. */
import type { EntryId, LoanUndo, ResolutionPlan, ResolutionUndo } from '@/domain';

import type { Statement } from '../client/db-client';
import type { EntryEditFields } from '../repositories/entry-columns';
import { gated } from '../repositories/guarded-delete-statements';
import { atStamp } from '../repositories/schedule-statements';
import type { Database } from '../startup/start-database';
import type { InstallmentRun, RunStop } from './installment-run';
import type { AttachmentChange } from './with-attachments';

export interface ResolveInput {
  readonly plans: readonly ResolutionPlan[];
  /** What each plan writes: the editor's fields plus the resolution's, or the resolution's alone. */
  readonly fields: EntryEditFields;
  /** Installments to pay through the loan rule beside the plans (Pay all due); none when absent. */
  readonly loans?: InstallmentRun;
  /**
   * Uploads to link and Attachments to remove, on the row `entryId` of the one plan (of a Transfer
   * the From half). Set by the open editor only: one plan, no `loans`. Absent or empty: none.
   */
  readonly attachments?: AttachmentChange & { readonly entryId: EntryId };
}

export interface ResolveResult {
  /** One per plan written, in order. */
  readonly undo: ResolutionUndo[];
  /** The status of each plan found already settled and left unwritten. */
  readonly settled: readonly ('posted' | 'skipped')[];
  /** Plans the write guard held back while others were stored or settled; their rows still wait. */
  readonly heldBack?: number;
  /** The write was sent and what was stored could not be read: the rest says what was planned. */
  readonly unchecked?: true;
  /** With `loans` only: one Undo record per Installment payment written, in pay order (undo them in reverse). */
  readonly loanUndos?: readonly LoanUndo[];
  /** With `loans` only: Installments the loan rule refused (overpay, closed Account, before the Loan's start); still waiting. */
  readonly loanRefused?: number;
  /** With `loans` only: the run stopped at a payment that was saved but could not be checked. */
  readonly loanUnchecked?: boolean;
  /** With `loans` only: the run wrote something and then stopped early. */
  readonly loanStopped?: RunStop;
}

/** The statements of the Attachments, given the Undo records of the plans written. */
export type AttachedTo = (written: readonly ResolutionUndo[]) => readonly Statement[];

/** What the write of the plans takes. */
export type PlanInput = ResolveInput & { readonly attached?: AttachedTo | undefined };

/**
 * Runs `resolve`, which writes what `attached` gives after the resolution. A row settled elsewhere
 * gets no statement, and its uploads are linked later, since the Entry is there.
 */
export async function resolveWithAttachments<T>(
  database: Database,
  { attachments, plans, loans }: ResolveInput,
  resolve: (attached?: AttachedTo) => Promise<T>,
): Promise<T> {
  if (!attachments?.add.length && !attachments?.remove.length) return resolve();
  const { entryId } = attachments;
  const [plan, ...others] = plans;
  const named = plan?.before.some((row) => row.id === entryId) ?? false;
  if (!named || others.length > 0 || loans !== undefined) {
    throw new Error('Attachments go with one plan of their own Entry, and no Installments.');
  }
  // Loaded before anything is read or written, and only for a save with Attachments.
  const { saveWithAttachments } = await import('./with-attachments');
  const on = { entryId, isNew: false };
  return saveWithAttachments(database, attachments, on, (attachedAt) =>
    resolve((undos) => {
      // The stamp the row gets from this write, so nothing goes in when it is held back.
      const row = undos[0]?.written.find(({ id }) => id === entryId);
      if (row === undefined) return [];
      const resolved = atStamp(row.id, row.updatedAt);
      return attachedAt(row.updatedAt).map((statement) => gated(statement, resolved));
    }),
  );
}
