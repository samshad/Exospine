/** How each open question is answered "Go back", the newest last. */
const open: (() => void)[] = [];

/** A question on screen says how it is answered "Go back". Call the result once it is answered. */
export function openQuestion(goBack: () => void): () => void {
  const answer = () => {
    goBack();
  };
  open.push(answer);
  return () => {
    const at = open.indexOf(answer);
    if (at !== -1) open.splice(at, 1);
  };
}

export function isQuestionOpen(): boolean {
  return open.length > 0;
}

/** Answers the newest open question "Go back"; the filed-return host then also answers all that wait. */
export function answerOpenQuestion(): void {
  open.at(-1)?.();
}
