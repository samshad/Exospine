import { OFFLINE_TEXT, STILL_SAVING_TEXT } from '@/shared/lib/sync-texts';
import type { EraseAllResult } from '@/domain/sync/status';
import { OTHER_TAB_TEXT } from '@/shared/lib/restore-clear-texts';

import { CHECKING_TEXT, type SignInStatus } from './sign-in-view';

export const ERASE_ALL_TEXT = 'Erase All Data';
export const ERASE_ALL_HINT = 'Erase your Google Drive data and this device';
export const ERASE_ALL_BACKUP_TEXT = 'Download a Backup';
export const ERASE_ALL_ATTACHMENTS_STAY_TEXT =
  'Your attachments stay in the Exospine folder in your Google Drive.';

const FAILED_TEXT = "Couldn't erase your data. Try again.";
const SIGN_IN_TO_ERASE_TEXT = 'Sign in with Google to erase your data.';

type Fault = Exclude<EraseAllResult['kind'], 'done' | 'waiting'>;

/** What an Erase All Data that did not begin says. */
export function eraseFaultText(fault: Fault): string {
  switch (fault) {
    case 'signed-out':
      return SIGN_IN_TO_ERASE_TEXT;
    case 'offline':
      return `${OFFLINE_TEXT}. Nothing was erased.`;
    case 'busy':
      return 'Exospine or Google Drive is busy. Nothing was erased. Try again in a moment.';
    case 'saving':
      return STILL_SAVING_TEXT;
    case 'stopped':
      return OTHER_TAB_TEXT;
    // The rest belong to other actions; an Erase answers none of them.
    case 'failed':
    case 'damaged':
    case 'safety-failed':
    case 'missing':
    case 'newer':
    case 'not-asked':
      return FAILED_TEXT;
  }
}

/** Why the button is off; null when an Erase can be asked for. */
export function eraseBlockedText(
  session: SignInStatus,
  otherAccount: boolean,
  tiedEmail: string | null,
): string | null {
  if (session === 'checking') return CHECKING_TEXT;
  if (session === 'offline') return OFFLINE_TEXT;
  if (session !== 'signed-in') return SIGN_IN_TO_ERASE_TEXT;
  if (!otherAccount) return null;
  const account = tiedEmail ?? 'another Google account';
  return `This device syncs with ${account}. Sign in as that account to erase your data.`;
}
