/** U+2060, the word joiner: invisible, and no line breaks at it. */
export const SIGN_JOINER = '\u2060';

/** The text without any sign joiner, for text that is pasted, stored or searched. */
export function withoutSignJoiner(text: string): string {
  return text.replaceAll(SIGN_JOINER, '');
}
