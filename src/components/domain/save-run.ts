import type { EditorSession } from '@/shared/hooks/use-editor-session';
import type { WaitingSession } from '@/shared/hooks/use-waiting-session';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

/**
 * Runs an editor's Save through its session: toasts "Saved" when the write lands, or `failedText`
 * when it fails (unless the Save Tracker keeps retrying it).
 */
export function runSave(
  session: Pick<EditorSession, 'run'> & Partial<Pick<WaitingSession, 'wait'>>,
  write: () => Promise<unknown>,
  failedText: string | ((error: unknown) => string),
): void {
  const saved = () => toast(SAVED_TEXT);
  session.run(write, saved, (error) => {
    // An editor that waits says "Saved." once a kept save has landed.
    session.wait?.(error, saved);
    toastIfNotKept(error, typeof failedText === 'string' ? failedText : failedText(error));
  });
}
