import { useRef } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import type { QuestionDialogData } from './sections/section-view';

/** A section's question at Save time: one button per choice, focus on the one that changes least. */
export function SectionQuestionDialog({
  question,
  returnFocus,
}: {
  question: QuestionDialogData | null;
  /** Puts focus back in the editor once the question has closed. */
  returnFocus: () => void;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  if (question === null) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) question.onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        // A stray press must not answer it: the second press of a double click on Save lands here.
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          buttons.current[question.safe]?.focus();
        }}
        // There is no trigger to return to, so Radix would drop focus on the page.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="min-w-0 wrap-anywhere">{question.title}</DialogTitle>
          <DialogDescription className="min-w-0 wrap-anywhere">{question.text}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {question.choices.map((choice, index) => (
            <Button
              key={choice.label}
              ref={(button) => {
                buttons.current[index] = button;
              }}
              type="button"
              variant={index === question.safe ? 'default' : 'outline'}
              onClick={choice.onChoose}
            >
              {choice.label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
