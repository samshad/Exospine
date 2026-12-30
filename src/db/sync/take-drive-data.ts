/**
 * The one place where a run takes over what Drive holds, for an untouched Device that joins and
 * for one that is behind a Restore: what came of it goes into the findings.
 */
import type { AccountTie } from '@/domain/sync/account-tie';

import { noteAsked } from './asked-note';
import type { DriveListing } from './read-listing';
import type { Faults } from './sync-faults';
import type { SyncFindings } from './sync-status';
import type { SyncRun } from './sync-run';
import { takeOver, type TakeOutcome, type TakeReason } from './take-over';

export interface TakeParts {
  readonly run: SyncRun;
  readonly findings: SyncFindings;
  readonly faults: Faults;
  readonly account: () => AccountTie | null;
  /** Tells the screens that the findings changed. */
  readonly changed: () => Promise<void>;
}

/** An open question stays until the data is replaced or another one takes its place. */
function note({ findings, faults }: TakeParts, outcome: TakeOutcome): void {
  // Untouched again since it was asked: nothing is left to choose.
  if (findings.question?.kind === 'join-choice') findings.question = null;
  switch (outcome.kind) {
    case 'replaced':
      Object.assign(findings, { question: null, behind: false, damaged: outcome.damaged });
      faults.note(outcome.fault);
      // It uploads this Device's file.
      faults.passAgain();
      break;
    case 'not-untouched':
      findings.question = { kind: 'join-choice' };
      break;
    case 'newer': {
      const { found, supported, device } = outcome;
      findings.question = { kind: 'newer-version', found, supported, device };
      break;
    }
    case 'currency-clash': {
      const { code, devices } = outcome;
      findings.question = { kind: 'currency-clash', code, devices };
      break;
    }
    case 'fault':
      faults.note(outcome.error);
      break;
    case 'failed':
      faults.failWrite();
      break;
    case 'missing':
      faults.missFiles();
      break;
    case 'damaged':
      findings.damaged = outcome.damaged;
      break;
    case 'left':
      break;
  }
}

export async function takeDriveData(
  parts: TakeParts,
  listing: DriveListing,
  reason: TakeReason,
): Promise<void> {
  await parts.changed();
  const outcome = await takeOver(parts.run, listing, reason, parts.account);
  note(parts, outcome);
  if (outcome.kind === 'not-untouched') {
    await noteAsked(parts.run, parts.findings, parts.account(), listing.marker);
  }
}
