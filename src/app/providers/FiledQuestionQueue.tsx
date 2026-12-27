import { DeleteDialog } from '@/components/domain/DeleteDialog';
import type { FiledQuestion } from '@/domain';
import { captureOpener, focusBack, type Opener } from '@/shared/lib/focus-opener';
import type { ReactNode } from 'react';

/**
 * `opener` is what had the focus when the write began; `signal` aborts on leaving, or with the
 * reason 'stay' when Back only answers the question.
 */
export type AskInQueue = (
  question: FiledQuestion,
  signal: AbortSignal,
  opener: Element | null,
) => Promise<boolean>;

interface Waiting {
  readonly id: number;
  readonly question: FiledQuestion;
  readonly answer: (yes: boolean) => void;
}

/**
 * The first waiting question. With none left, the focus goes back to `opener`: a dialog with no
 * trigger would drop it.
 */
function dialogFor(
  shown: Waiting | undefined,
  opener: Opener | null,
  leaving: AbortSignal,
): ReactNode {
  if (shown === undefined) {
    // The ref's cleanup runs when the next question opens or the host goes away.
    return (
      <span hidden ref={(span) => (span === null ? undefined : focusBack(opener, { leaving }))} />
    );
  }
  return (
    <DeleteDialog
      key={shown.id}
      open
      title={shown.question.title}
      message={shown.question.text}
      cancelLabel={shown.question.cancel}
      cancelVariant="default"
      // The second click of a double-click on the button that asked lands beside the question.
      closeOnOutsidePress={false}
      pressGuard
      // The queue gives the focus back, once no question is left.
      onCloseAutoFocus={(event) => {
        event.preventDefault();
      }}
      onClose={() => {
        shown.answer(false);
      }}
      actions={[
        {
          key: 'anyway',
          label: shown.question.confirm,
          variant: 'outline',
          onSelect: () => {
            shown.answer(true);
          },
        },
      ]}
    />
  );
}

/**
 * Whether a write goes on from the question before, so the first opener still counts: this one is
 * the button that answered it, or there is none and the first is still turned off by its write.
 */
function continues(first: Opener | null, answeredWith: Element | null, opener: Element | null) {
  if (first?.element.isConnected !== true) return false;
  return opener === null ? first.element.hasAttribute('disabled') : opener === answeredWith;
}

/**
 * The questions that wait, one shown at a time in the order asked. The host loads this file with
 * the first question, so none of it is in the main chunk; `show` draws over the host's screens.
 */
export function createFiledQuestionQueue(show: (dialog: ReactNode) => void): AskInQueue {
  let waiting: readonly Waiting[] = [];
  let first: Opener | null = null;
  let answeredWith: Element | null = null;
  let lastId = 0;
  const keep = (next: readonly Waiting[], leaving: AbortSignal) => {
    waiting = next;
    show(dialogFor(next[0], first, leaving));
  };

  return (question, signal, opener) =>
    new Promise((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }
      if (waiting.length === 0 && !continues(first, answeredWith, opener))
        first = captureOpener(opener);
      lastId += 1;
      const item: Waiting = {
        id: lastId,
        question,
        answer: (yes) => {
          answeredWith = document.activeElement;
          resolve(yes);
          keep(
            waiting.filter((other) => other !== item),
            signal,
          );
        },
      };
      signal.addEventListener('abort', () => {
        if (!waiting.includes(item)) return;
        // The opener belongs to the screen being left.
        if (signal.reason !== 'stay') first = null;
        item.answer(false);
      });
      keep([...waiting, item], signal);
    });
}
