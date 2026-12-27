import type { FiledQuestion } from '@/domain';
import { createContext, useContext } from 'react';

/**
 * Asks whether to change a filed return (ADR 0046): true for the verb's button, false for "Go
 * back". `src/db` only calls it; the app shows the dialog. `opener` is what had the focus when
 * the write began, for the dialog to give it back.
 */
export type FiledQuestionPort = (
  question: FiledQuestion,
  opener: Element | null,
) => Promise<boolean>;

/** Nobody can ask, so nothing that would change a filed return is written. */
const refuse: FiledQuestionPort = () =>
  Promise.reject(new Error('No screen can ask about a filed return.'));

const FiledQuestionContext = createContext<FiledQuestionPort>(refuse);

export const FiledQuestionProvider = FiledQuestionContext.Provider;

export function useFiledQuestion(): FiledQuestionPort {
  return useContext(FiledQuestionContext);
}
