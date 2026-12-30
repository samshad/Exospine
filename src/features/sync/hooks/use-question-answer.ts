import { OFFLINE_TEXT, STILL_SAVING_TEXT } from '@/shared/lib/sync-texts';
import { useSessionActions, useSyncActions, useSyncStatus } from '@/db';
import type { SyncActionResult } from '@/domain/sync/status';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';

import {
  faultText,
  questionKey,
  type QuestionAnswer,
  type SyncQuestion,
} from '../model/question-view';

export interface QuestionAnswering {
  /** The answer that is being worked on. */
  readonly running: QuestionAnswer | null;
  readonly error: string | null;
  readonly answer: (choice: QuestionAnswer) => void;
}

/** True once the notice the box was opened for is no longer there, or has changed. */
export function useQuestionGone(notice: SyncQuestion): boolean {
  const own = questionKey(notice);
  return !useSyncStatus().notices.some((other) => questionKey(other) === own);
}

/** Container hook for the buttons of one question box. Every button calls its own action. */
export function useQuestionAnswer(
  notice: SyncQuestion,
  openClearDevice: () => void,
  close: () => void,
): QuestionAnswering {
  const { combine, replace, applyDeletions, keepItems, startAgain } = useSyncActions();
  const { signIn } = useSessionActions();
  const once = useWriteOnce();
  const [running, setRunning] = useState<QuestionAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Null when there is nothing to say: done, or the page is leaving for Google.
  const act = async (action: () => Promise<SyncActionResult>) => {
    const result = await action();
    if (result.kind !== 'done') return faultText(result);
    guardSecondPress();
    close();
    return null;
  };
  const signInThere = async () => {
    const email = notice.kind === 'wrong-account' ? notice.tiedEmail : null;
    const result = await signIn(email ?? undefined);
    if (result === 'saving') return STILL_SAVING_TEXT;
    return result === 'offline' ? OFFLINE_TEXT : null;
  };

  const run = (choice: Exclude<QuestionAnswer, 'clear'>): Promise<string | null> => {
    switch (choice) {
      case 'combine':
        return act(combine);
      case 'replace':
        return act(replace);
      case 'apply':
        return act(applyDeletions);
      case 'keep':
        return act(keepItems);
      case 'start':
        return act(startAgain);
      case 'sign-in':
        return signInThere();
    }
  };

  return {
    running,
    error,
    answer: (choice) => {
      void once(() => {
        // Clearing has its own box, with its typed word.
        if (choice === 'clear') {
          close();
          openClearDevice();
          return Promise.resolve();
        }
        setRunning(choice);
        setError(null);
        return run(choice)
          .then(setError, () => {
            setError(faultText({ kind: 'failed' }));
          })
          .finally(() => {
            setRunning(null);
          });
      });
    },
  };
}
