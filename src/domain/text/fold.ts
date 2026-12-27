import { withoutSignJoiner } from '../money/sign-joiner';

/** Folds accents and case so "Café" and "cafe" compare equal. */
export function foldText(s: string): string {
  return withoutSignJoiner(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
