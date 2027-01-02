/**
 * What Mark paid, Skip and Undo answer after their write, read from what was stored: the SQL guard
 * may have held any of it back. With the plan of the Undo's write; nothing here saves.
 */
import {
  type Account,
  checkUndo,
  type ResolutionPlan,
  type ResolutionUndo,
  type UndoRefusal,
  type UtcMillis,
} from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import type { ReadClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { listAccounts } from '../repositories/accounts-repository';
import { entriesWithAttachments } from '../repositories/attachments-repository';
import { undoResolutionStatements } from '../repositories/schedule-statements';
import { NOT_SAVED_TEXT, saveKeys } from '../save/save-keys';
import type { PlannedWrite } from './planned-write';
import type { ReadAgain } from './read-again';
import { readResolutionOutcomes, readUndoLanded, settledAs, storedRows } from './resolution-landed';
import type { ResolveResult } from './resolve-input';

type Resolved = Pick<ResolveResult, 'undo' | 'settled' | 'heldBack' | 'unchecked'> & {
  /** One per Undo record, in the same order. */
  readonly plans: readonly ResolutionPlan[];
};

/** `held`: a row still waits, so the plan was not stored and nobody else settled it. */
async function fatesOf(client: ReadClient, plans: readonly ResolutionPlan[]) {
  const outcomes = await readResolutionOutcomes(client, plans);
  return Promise.all(
    plans.map(async (plan, index) => {
      if (outcomes[index] === 'landed') return 'landed';
      const stored = await storedRows(
        client,
        plan.before.map((row) => row.id),
      );
      return settledAs(stored) ?? (stored.every((row) => row === null) ? 'gone' : 'held');
    }),
  );
}

/** Says `unchecked` when `read` cannot be done: the caller answers from its plan then. */
async function readBack<T>(again: ReadAgain, read: () => Promise<T>): Promise<T | 'unchecked'> {
  try {
    return await again(read);
  } catch (error) {
    if (error instanceof UncheckedSaveError) return 'unchecked';
    throw error;
  }
}

/** Throws as not saved when something was held back and nothing was stored or settled. */
export async function checkResolved<T extends Resolved>(
  client: ReadClient,
  again: ReadAgain,
  result: T,
  onNotSaved: () => void,
): Promise<T> {
  const fates = await readBack(again, () => fatesOf(client, result.plans));
  if (fates === 'unchecked') return { ...result, unchecked: true };
  const undo = result.undo.filter((_, index) => fates[index] === 'landed');
  const settled = [
    ...result.settled,
    ...fates.filter((fate) => fate === 'posted' || fate === 'skipped'),
  ];
  const heldBack = fates.filter((fate) => fate === 'held').length;
  if (heldBack > 0 && undo.length === 0 && settled.length === 0) {
    onNotSaved();
    throw new StorageError(new Error(NOT_SAVED_TEXT));
  }
  return { ...result, undo, settled, ...(heldBack > 0 ? { heldBack } : {}) };
}

/** Why `undo` cannot be taken back, by the rows as they are now; null when it can. */
async function refusalNow(
  client: ReadClient,
  undo: ResolutionUndo,
  accounts: readonly Account[],
): Promise<UndoRefusal | null> {
  const current = await storedRows(
    client,
    [...undo.written, ...undo.next].map((row) => row.id),
  );
  const linked = await entriesWithAttachments(
    client,
    undo.next.map((row) => row.id),
  );
  return checkUndo(undo, current, { accounts, nextHasLinks: linked.size > 0 });
}

interface UndoCheck {
  readonly undos: readonly ResolutionUndo[];
  /** One per Undo: why it was not sent, or null for a sent one. */
  readonly refusals: readonly (UndoRefusal | null)[];
  /** The time the write was planned with. */
  readonly now: UtcMillis;
  readonly unchecked?: true;
}

/** The Undo's one write: the records that pass the check now, and what the check after it needs. */
export async function planUndo(
  client: ReadClient,
  undos: readonly ResolutionUndo[],
  now: UtcMillis,
): Promise<PlannedWrite<UndoCheck>> {
  const accounts = await listAccounts(client);
  const refusals: (UndoRefusal | null)[] = [];
  const statements: Statement[] = [];
  for (const undo of undos) {
    const refusal = await refusalNow(client, undo, accounts);
    refusals.push(refusal);
    if (refusal === null) statements.push(...undoResolutionStatements(undo, now));
  }
  return {
    key: saveKeys.resolution(
      undos.flatMap((undo) => [...undo.written, ...undo.next].map((row) => row.id)),
    ),
    statements,
    result: { undos, refusals, now },
  };
}

/** An Undo that was sent and is not stored is refused, for the reason the rows give now. */
export async function checkUndone(
  client: ReadClient,
  again: ReadAgain,
  result: UndoCheck,
): Promise<UndoCheck> {
  const { undos, refusals, now } = result;
  const checked = await readBack(again, async () => {
    const sent = undos.filter((_, index) => refusals[index] === null);
    const landed = await readUndoLanded(client, sent, now);
    const missed = new Set(sent.filter((_, index) => !landed[index]));
    const accounts = await listAccounts(client);
    return Promise.all(
      undos.map(async (undo, index) =>
        missed.has(undo)
          ? ((await refusalNow(client, undo, accounts)) ?? 'changed')
          : (refusals[index] ?? null),
      ),
    );
  });
  return checked === 'unchecked'
    ? { ...result, unchecked: true }
    : { ...result, refusals: checked };
}
