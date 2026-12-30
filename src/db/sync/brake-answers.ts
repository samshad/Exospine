/**
 * The two answers to the brake. Each looks at Drive anew and plans again: Apply writes the merge
 * after a Safety Backup, Keep them brings the items back past their markers.
 */
import { standing } from '@/domain/sync/epoch';
import type { SyncActionResult } from '@/domain/sync/status';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState, readMergeBase } from '../repositories/sync-state-repository';
import { type ActionParts, faultResult } from './action-parts';
import { mergeQuietly, readUnseen } from './check';
import type { Read } from './place-files';
import { readListing } from './read-listing';
import { saveSafetyBackup } from './safety-backup';
import { readEpochPlace } from './upload';

/** How often it is tried again when a save came before the write. */
const TRIES = 3;

type Answer = SyncActionResult;

const NOT_ASKED: Answer = { kind: 'not-asked' };

/** The files the brake stopped at, or what came before the answer. */
async function readSource({ run, findings, account }: ActionParts): Promise<Read | Answer> {
  if (findings.question?.kind !== 'brake') return NOT_ASKED;
  const { tie, deviceId } = await readSyncDevice(run.client);
  if (tie === null) return NOT_ASKED;
  if (account(tie) === null) return { kind: 'stopped' };
  if ((await getSyncState(run.client, 'job')) !== null) return { kind: 'busy' };
  const listed = await readListing(run.drive, deviceId);
  if (!listed.ok) return faultResult(listed.error);
  const listing = listed.value;
  const where = standing(await readEpochPlace(run.client), listing.marker);
  // An erase, a removal or a Restore on another Device comes first; the next run shows it.
  if (where !== 'current' || listing.removed) return NOT_ASKED;

  const read = await readUnseen(run, listing);
  if ('kind' in read) {
    if (read.kind === 'fault') return faultResult(read.error);
    const { found, supported, device } = read;
    findings.question = { kind: 'newer-version', found, supported, device };
    return { kind: 'newer' };
  }
  if (read.files.length > 0) return read;
  if (read.fault) return faultResult(read.fault);
  // Nothing of what the brake stopped at is left to merge.
  findings.question = null;
  return read.damaged.length > 0 ? { kind: 'damaged', devices: read.damaged } : NOT_ASKED;
}

/** The write went through and only its answer was lost, when the files are noted as merged. */
async function afterFailed({ run }: ActionParts, { seen }: Read): Promise<Answer> {
  for (const { id, revision } of seen) {
    if ((await getSyncState(run.client, `seen:${id}`)) !== revision) return { kind: 'failed' };
  }
  return { kind: 'done' };
}

async function answerBrake(parts: ActionParts, kind: 'apply' | 'keep'): Promise<Answer> {
  const { run, findings } = parts;
  const read = await readSource(parts);
  if ('kind' in read) return read;

  for (let tries = 1; tries <= TRIES; tries += 1) {
    if (run.stopped()) return { kind: 'stopped' };
    // A Clear has been here: no copy of an emptied Device, and nothing written to it.
    if (!(await readMergeBase(run.client)).recording) return NOT_ASKED;
    let result;
    if (kind === 'keep') result = await mergeQuietly(run, read, { kind });
    else {
      const saved = await saveSafetyBackup(run, 'brake');
      if (!saved.ok) return { kind: 'safety-failed' };
      result = await mergeQuietly(run, read, { kind, base: saved.value.base });
    }
    if (result.kind === 'stale') continue;
    if (result.kind === 'busy') return { kind: 'saving' };
    if (result.kind === 'currency-clash') {
      const { code, devices } = result;
      findings.question = { kind: 'currency-clash', code, devices };
      return NOT_ASKED;
    }
    const answer: Answer =
      result.kind === 'written' ? { kind: 'done' } : await afterFailed(parts, read);
    if (answer.kind !== 'done') return answer;
    Object.assign(findings, { question: null, damaged: read.damaged });
    if (!run.stopped()) await run.queryClient.invalidateQueries();
    return answer;
  }
  // Something is saved all the time.
  return { kind: 'saving' };
}

export const applyBrake = (parts: ActionParts): Promise<Answer> => answerBrake(parts, 'apply');

export const keepDeleted = (parts: ActionParts): Promise<Answer> => answerBrake(parts, 'keep');
