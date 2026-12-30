import type { SyncActionFault, SyncNotice } from '@/domain/sync/status';
import { RESTORE_DRIVE_SAFETY_TEXT } from '@/shared/lib/restore-tied-texts';

import { OFFLINE_TEXT, STILL_SAVING_TEXT } from './sign-in-view';
import { syncNoticeView } from './sync-notice-view';
import { MISSING_DATA_TEXT } from './sync-status-line';

/** The notices that ask the person something. */
export type SyncQuestion = Extract<
  SyncNotice,
  { kind: 'join-choice' | 'brake' | 'wrong-account' | 'erased' | 'removed' }
>;

export function isQuestion(notice: SyncNotice): notice is SyncQuestion {
  switch (notice.kind) {
    case 'join-choice':
    case 'brake':
    case 'wrong-account':
    case 'erased':
    case 'removed':
      return true;
    default:
      return false;
  }
}

/** One text for one question: a notice that differs is another question. */
export function questionKey(notice: SyncNotice): string {
  return `${notice.kind} ${syncNoticeView(notice).text}`;
}

export type QuestionAnswer =
  'combine' | 'replace' | 'apply' | 'keep' | 'sign-in' | 'clear' | 'start';

export interface QuestionChoice {
  readonly answer: QuestionAnswer;
  /** Null: Clear This Device, which the box names itself. */
  readonly label: string | null;
  /** What this answer does to the data. */
  readonly effect: string;
  readonly destructive?: true;
}

export interface QuestionView {
  readonly title: string;
  readonly text: string;
  readonly choices: readonly QuestionChoice[];
}

const CLEAR: QuestionChoice = {
  answer: 'clear',
  label: null,
  effect:
    'Clear This Device removes all data from this device and signs it out. Nothing in Google Drive or on your other devices is removed.',
  destructive: true,
};

function choicesOf(notice: SyncQuestion): Pick<QuestionView, 'title' | 'choices'> {
  switch (notice.kind) {
    case 'join-choice':
      return {
        title: 'Combine or replace?',
        choices: [
          {
            answer: 'combine',
            label: 'Combine',
            effect:
              'Combine puts both together, here and on your other devices. An item already deleted on another device may be removed here too.',
          },
          {
            answer: 'replace',
            label: 'Replace with my Drive data',
            effect:
              'Replace with my Drive data removes the data and synced settings on this device and puts your Google Drive data in their place. A Safety Backup of this device is saved to Google Drive first. Your other devices do not change.',
            destructive: true,
          },
        ],
      };
    case 'brake':
      return {
        title: 'Apply these deletions?',
        choices: [
          {
            answer: 'apply',
            label: 'Apply',
            effect:
              'Apply removes these items from this device too. A Safety Backup of this device is saved to Google Drive first.',
            destructive: true,
          },
          {
            answer: 'keep',
            label: 'Keep them',
            effect: 'Keep them leaves the items here and brings them back on your other devices.',
          },
        ],
      };
    case 'wrong-account':
      return {
        title: 'Another Google account',
        choices: [
          {
            answer: 'sign-in',
            label: 'Sign in as that account',
            effect:
              'Sign in as that account to sync again. Until then, Sync changes nothing here or in Google Drive.',
          },
          CLEAR,
        ],
      };
    case 'erased':
      return {
        title: 'Your Drive data was erased',
        choices: [
          {
            answer: 'start',
            label: 'Start Again',
            effect:
              'Start Again uploads the data on this device to Google Drive, combined with what another device has put there since. Devices that sync again get it too.',
          },
          CLEAR,
        ],
      };
    case 'removed':
      return {
        title: 'Removed from Sync',
        choices: [
          {
            answer: 'start',
            label: 'Start Again',
            effect:
              'Start Again combines the data on this device with your Google Drive data, and your other devices get it. If your data was restored from a Backup meanwhile, this device takes the restored data instead, after saving a Safety Backup to Google Drive.',
          },
          CLEAR,
        ],
      };
  }
}

/** What the box of one question says. */
export function questionView(notice: SyncQuestion): QuestionView {
  return { text: syncNoticeView(notice).text, ...choicesOf(notice) };
}

/** Why an answer did not go through. */
export function faultText(fault: SyncActionFault): string {
  switch (fault.kind) {
    case 'damaged':
      return `Couldn't read the data of ${fault.devices.join(', ')}. Open Exospine there to mend it.`;
    case 'safety-failed':
      return RESTORE_DRIVE_SAFETY_TEXT;
    case 'missing':
      return MISSING_DATA_TEXT;
    case 'newer':
      return 'Your Google Drive has data from a newer version. Reload to update Exospine.';
    case 'saving':
      return STILL_SAVING_TEXT;
    case 'offline':
      return OFFLINE_TEXT;
    case 'busy':
      return 'Sync is busy. Try again in a moment.';
    case 'failed':
      return "That didn't work. Try again.";
    case 'stopped':
      return "Couldn't do that. Check your sign-in, or reload, and try again.";
    case 'not-asked':
      return 'This question is no longer open. Close this box.';
  }
}
