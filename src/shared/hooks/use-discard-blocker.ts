import { answerOpenQuestion, isQuestionOpen } from '@/shared/lib/open-question';
import { useEffect, useState } from 'react';
import { type Blocker, type BlockerFunction, NavigationType, useBlocker } from 'react-router';

const NOT_BLOCKED: Blocker = {
  state: 'unblocked',
  reset: undefined,
  proceed: undefined,
  location: undefined,
};

/**
 * Blocks leaving the page while `shouldBlock()` is true; the dialog then asks to discard. It gets
 * the leave, so a screen can let some addresses through. With a question open, Back or Forward only
 * answers it "Go back", with or without something to discard: the page and the dialog stay as they are.
 * `givenBack`: no dialog asks, so a blocked leave is given back at once and never made later.
 */
export function useDiscardBlocker(shouldBlock: BlockerFunction, givenBack = false): Blocker {
  const [answered, setAnswered] = useState(false);
  const blocker = useBlocker((leave) => {
    const answers = isQuestionOpen() && leave.historyAction === NavigationType.Pop;
    if (answers) answerOpenQuestion();
    const blocks = !answers && shouldBlock(leave);
    setAnswered(answers || (givenBack && blocks));
    return answers || blocks;
  });
  useEffect(() => {
    if (answered && blocker.state === 'blocked') blocker.reset();
  }, [answered, blocker]);
  return answered ? NOT_BLOCKED : blocker;
}

/**
 * Back and Forward do nothing while `busy()`; it is asked at each press. A redirect of the app
 * still goes. Like every blocker, the only one on its page.
 */
export function useHeldHistory(busy: () => boolean): void {
  useDiscardBlocker(({ historyAction }) => historyAction === NavigationType.Pop && busy(), true);
}

export type DiscardBlocker = ReturnType<typeof useDiscardBlocker>;

/** What the discard dialog draws and calls. */
export interface DiscardDialog {
  readonly open: boolean;
  readonly saving: boolean;
  readonly keepEditing: () => void;
  readonly discard: () => void;
}

/**
 * What the discard dialog needs from a blocked leave. `inFlight.current` is read when
 * Discard is pressed: a save in flight finishes first, so it cannot be dropped.
 * It calls no hooks; the `use` name lets callers pass a ref during render (react-hooks/refs).
 */
export function useDiscardDialog(
  blocker: DiscardBlocker,
  saving: boolean,
  inFlight: { readonly current: boolean },
): DiscardDialog {
  return {
    open: blocker.state === 'blocked',
    saving,
    keepEditing: () => {
      if (blocker.state === 'blocked') blocker.reset();
    },
    discard: () => {
      if (blocker.state === 'blocked' && !inFlight.current) blocker.proceed();
    },
  };
}
