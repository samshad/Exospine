import { openQuestion } from '@/shared/lib/open-question';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { QuestionDialogData } from '../components/sections/section-view';
import type {
  SectionAnswers,
  SectionChoice,
  SectionQuestion,
} from '../model/sections/section-model';

interface Pending {
  question: SectionQuestion<unknown>;
  settle: (choice: SectionChoice<unknown> | null) => void;
}

/**
 * Asks the sections' questions one at a time. A `back` choice or closing the dialog resolves
 * `null` at once; asking while one is open resolves `null`.
 */
export function useSectionQuestions(): {
  dialog: QuestionDialogData | null;
  ask(
    questions: readonly { id: string; question: SectionQuestion<unknown> }[],
  ): Promise<SectionAnswers | null>;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const open = useRef<Pending | null>(null);

  const ask = useCallback(
    async (
      questions: readonly { id: string; question: SectionQuestion<unknown> }[],
    ): Promise<SectionAnswers | null> => {
      if (open.current !== null) return null;
      const answers: Record<string, unknown> = {};
      for (const { id, question } of questions) {
        const choice = await new Promise<SectionChoice<unknown> | null>((resolve) => {
          const next: Pending = {
            question,
            settle: (picked) => {
              open.current = null;
              answered();
              setPending(null);
              resolve(picked);
            },
          };
          const answered = openQuestion(() => {
            next.settle(null);
          });
          open.current = next;
          setPending(next);
        });
        if (choice === null || choice.kind === 'back') return null;
        answers[id] = choice.answer;
      }
      return answers;
    },
    [],
  );

  // An editor that closes mid-question leaves no promise waiting.
  useEffect(() => () => open.current?.settle(null), []);

  const dialog: QuestionDialogData | null = pending && {
    title: pending.question.title,
    text: pending.question.text,
    choices: pending.question.choices.map((choice) => ({
      label: choice.label,
      onChoose: () => {
        pending.settle(choice);
      },
    })),
    safe: pending.question.safe,
    onClose: () => {
      pending.settle(null);
    },
  };
  return { dialog, ask };
}
