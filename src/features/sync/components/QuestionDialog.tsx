import { OwnPressButton } from '@/components/domain/SteadyButton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { startOnDialog } from '@/components/ui/start-on-dialog';
import { cn } from 'cn';
import { Loader2Icon } from 'lucide-react';

import type { QuestionAnswer, QuestionView } from '../model/question-view';

interface QuestionDialogProps {
  readonly open: boolean;
  readonly view: QuestionView;
  readonly running: QuestionAnswer | null;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onAnswer: (answer: QuestionAnswer) => void;
}

/** One question of Sync: what each answer does, and the answers. Closing answers nothing. */
export function QuestionDialog({
  open,
  view,
  running,
  error,
  onClose,
  onAnswer,
}: QuestionDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && running === null) onClose();
      }}
    >
      {/* Not on the first answer: a held or second press on "Answer" would give it. */}
      <DialogContent onOpenAutoFocus={startOnDialog} showCloseButton={running === null}>
        <DialogHeader className="min-w-0">
          <DialogTitle>{view.title}</DialogTitle>
          <DialogDescription className="wrap-anywhere">{view.text}</DialogDescription>
        </DialogHeader>
        <ul className="flex min-w-0 flex-col gap-2 text-sm wrap-anywhere">
          {view.choices.map((choice) => (
            <li key={choice.answer}>{choice.effect}</li>
          ))}
        </ul>
        {error !== null && (
          <p role="alert" className="min-w-0 text-sm wrap-anywhere text-destructive">
            {error}
          </p>
        )}
        <DialogFooter className="flex-col sm:flex-row sm:flex-wrap">
          {view.choices.map(({ answer, label, destructive }) => (
            <OwnPressButton
              key={answer}
              variant="outline"
              className={cn(
                'h-auto min-h-11 w-full whitespace-normal sm:w-auto',
                destructive && 'text-destructive',
              )}
              disabled={running !== null}
              aria-busy={running === answer}
              onClick={() => {
                onAnswer(answer);
              }}
            >
              {running === answer && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {label ?? <>Clear This Device</>}
            </OwnPressButton>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
