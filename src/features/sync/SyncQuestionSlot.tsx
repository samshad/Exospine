import { guardEveryPress } from '@/shared/lib/second-press';
import { useEffect, useRef, useState } from 'react';

import { QuestionDialog } from './components/QuestionDialog';
import { useQuestionAnswer, useQuestionGone } from './hooks/use-question-answer';
import { questionView, type SyncQuestion } from './model/question-view';

export interface SyncQuestionSlotProps {
  /** The notice as it was when "Answer" was pressed; key the slot by that press. */
  readonly notice: SyncQuestion;
  /** Opens the Clear This Device box. */
  readonly openClearDevice: () => void;
}

/** The box of one Sync question. It never answers another notice than the one it was opened for. */
export function SyncQuestionSlot({ notice, openClearDevice }: SyncQuestionSlotProps) {
  const gone = useQuestionGone(notice);
  const [open, setOpen] = useState(true);
  // Closed for good: the same notice coming back does not open the box by itself.
  if (open && gone) setOpen(false);

  const answered = useRef(false);
  const { running, error, answer } = useQuestionAnswer(notice, openClearDevice, () => {
    answered.current = true;
    setOpen(false);
  });
  // The notice of an answer can go a moment before the answer is in; that is no close by itself.
  const working = running !== null;
  useEffect(() => {
    // Closed by itself: a press on its way must not land on what is behind.
    if (gone && !working && !answered.current) guardEveryPress();
  }, [gone, working]);

  return (
    <QuestionDialog
      open={open}
      view={questionView(notice)}
      running={running}
      error={error}
      onClose={() => {
        setOpen(false);
      }}
      onAnswer={answer}
    />
  );
}
