/**
 * The text without characters that show as nothing (the sign joiner, zero-width spaces, direction
 * marks), so that pasted text compares as it looks.
 */
export function withoutInvisible(text: string): string {
  return text.replace(/\p{Default_Ignorable_Code_Point}/gu, '');
}

/** Folds accents and case so "Café" and "cafe" compare equal. */
export function foldText(s: string): string {
  return withoutInvisible(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
