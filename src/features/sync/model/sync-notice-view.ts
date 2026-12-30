import { OFFLINE_TEXT } from '@/shared/lib/sync-texts';
import type { SafetyDownloadResult, SyncNotice } from '@/domain/sync/status';

import { EXPIRED_TEXT, SIGN_IN_TEXT } from './sign-in-view';

export type NoticeAction =
  | { readonly kind: 'answer' | 'reload' | 'sign-in' | 'dismiss'; readonly label: string }
  | { readonly kind: 'download'; readonly label: string; readonly safetyId: string };

export interface SyncNoticeView {
  readonly text: string;
  readonly actions: readonly NoticeAction[];
}

/** One button of the notice line. */
export interface NoticeButton {
  readonly label: string;
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

const ANSWER: NoticeAction = { kind: 'answer', label: 'Answer' };
const DISMISS: NoticeAction = { kind: 'dismiss', label: 'Dismiss' };

/** The buttons of a notice about data that was replaced, or copied first. */
function kept(safetyId: string | null): readonly NoticeAction[] {
  if (safetyId === null) return [DISMISS];
  return [DISMISS, { kind: 'download', label: 'Download Safety Backup', safetyId }];
}

/** What a Sync notice says and what can be done about it. */
export function syncNoticeView(notice: SyncNotice): SyncNoticeView {
  switch (notice.kind) {
    case 'erased':
      return {
        text: 'Your Google Drive data was erased on another device. This device still has its data.',
        actions: [ANSWER],
      };
    case 'removed':
      return {
        text: 'This device was removed from Sync. It still has its data.',
        actions: [ANSWER],
      };
    case 'wrong-account':
      return {
        text: `This device syncs with ${notice.tiedEmail ?? 'another Google account'}.`,
        actions: [ANSWER],
      };
    case 'newer-version':
      return {
        text: `Newer schema version ${String(notice.found)} detected in ${notice.device} (supported: ${String(notice.supported)}). Reload to update Exospine.`,
        actions: [{ kind: 'reload', label: 'Reload' }],
      };
    case 'currency-clash': {
      const [first, second] = notice.devices;
      return {
        text: `${notice.code} has different decimals on ${first} and ${second}. Sync is paused so that no amount is misread.`,
        actions: [],
      };
    }
    case 'join-choice':
      return {
        text: 'This device and your Google Drive both have data. Combine them, or replace what is here?',
        actions: [ANSWER],
      };
    case 'brake': {
      const items = notice.count === 1 ? '1 item' : `${String(notice.count)} items`;
      return { text: `${notice.device} deleted ${items}. Apply this here too?`, actions: [ANSWER] };
    }
    case 'sign-in-expired':
      return { text: EXPIRED_TEXT, actions: [{ kind: 'sign-in', label: SIGN_IN_TEXT }] };
    case 'restored':
      return { text: 'Your data was restored from a Backup', actions: kept(notice.safetyId) };
    case 'safety-saved':
      return { text: 'Safety Backup saved.', actions: kept(notice.safetyId) };
  }
}

/** The toast after a Safety Backup that could not be downloaded. */
export function downloadFaultText(fault: Exclude<SafetyDownloadResult['kind'], 'done'>): string {
  if (fault === 'offline') return OFFLINE_TEXT;
  if (fault === 'missing') return "Couldn't find the Safety Backup in Google Drive.";
  return "Couldn't download the Safety Backup. Try again.";
}
