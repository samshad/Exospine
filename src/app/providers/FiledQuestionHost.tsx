import { type FiledQuestionPort, FiledQuestionProvider } from '@/db';
import { openQuestion } from '@/shared/lib/open-question';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import type { AskInQueue } from './FiledQuestionQueue';

/**
 * Shows the filed-return question over whatever screen is open. A change of path or the host going
 * away answers "Go back" to the open question and to all that wait (rule 15). So does Back that an
 * unsaved form holds, with the reason 'stay'.
 */
export function FiledQuestionHost({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [dialog, setDialog] = useState<ReactNode>(null);
  const queue = useRef<AskInQueue | null>(null);
  // Aborted on leaving, which answers every question asked until then, loaded or not.
  const leaving = useRef(new AbortController());
  const gone = useRef(false);

  const goBack = useCallback((reason?: 'stay') => {
    const asked = leaving.current;
    leaving.current = new AbortController();
    asked.abort(reason);
  }, []);

  const ask = useCallback<FiledQuestionPort>(
    (question, opener) => {
      if (gone.current) return Promise.resolve(false);
      const { signal } = leaving.current;
      const answered = openQuestion(() => {
        goBack('stay');
      });
      const answer = new Promise<boolean>((resolve, reject) => {
        signal.addEventListener('abort', () => {
          resolve(false);
        });
        // The queue and the dialog load with the first question, so they stay out of the main chunk.
        import('./FiledQuestionQueue').then((module) => {
          queue.current ??= module.createFiledQuestionQueue(setDialog);
          void queue.current(question, signal, opener).then(resolve);
        }, reject);
      });
      void answer.then(answered, answered);
      return answer;
    },
    [goBack],
  );

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  // The cleanup also runs when the host goes away.
  useEffect(
    () => () => {
      goBack();
    },
    [pathname, goBack],
  );

  return (
    <FiledQuestionProvider value={ask}>
      {children}
      {dialog}
    </FiledQuestionProvider>
  );
}
