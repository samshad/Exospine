import type { Direction } from '../entries/entry-facts';
import { parseImportDirection } from './csv-parse-helpers';

const LEADING_SIGN = /^[-+\u2212\u2013\u2014]/;
const TRAILING_SIGN = /[-+\u2212\u2013\u2014]$/;
/**
 * "20.-" and "1.500,-" close a whole number: a mark right after a dot or comma is no sign. Nor is
 * the second one of "100,--", which some write for "no cents".
 */
const NO_SIGN_AFTER = /[.,]\s*[-\u2212\u2013\u2014]*$/;
const MARK = /(?:\(\s*(cr|dr)\.?\s*\)|(?<![A-Za-z])(cr|dr)\.?)$/i;

export interface SignedText {
  readonly body: string;
  /** The signs as written, one for each found. */
  readonly signs: readonly string[];
  readonly brackets: boolean;
}

/** Cuts the CR or DR that a bank writes after an amount, and gives the direction that it says. */
export function cutDirectionMark(text: string): { body: string; marked: Direction | null } {
  const mark = MARK.exec(text);
  if (!mark) return { body: text, marked: null };
  const word = parseImportDirection(mark[1] ?? mark[2] ?? '');
  return { body: text.slice(0, mark.index).trim(), marked: word.ok ? word.value : null };
}

/** Takes the brackets around an amount and its sign off; a bank may also write the sign after. */
export function stripSigns(raw: string, eitherSide: boolean): SignedText | null {
  let s = raw.trim();
  const signs: string[] = [];
  const brackets = s.startsWith('(') && s.endsWith(')');
  if (brackets) s = s.slice(1, -1).trim();
  const lead = LEADING_SIGN.exec(s)?.[0];
  if (lead !== undefined) {
    signs.push(lead);
    s = s.slice(1).trim();
  }
  const trail = eitherSide ? TRAILING_SIGN.exec(s)?.[0] : undefined;
  if (trail !== undefined && !NO_SIGN_AFTER.test(s.slice(0, -1).trimEnd())) {
    signs.push(trail);
    s = s.slice(0, -1).trim();
  }
  return s === '' ? null : { body: s, signs, brackets };
}

/**
 * The one sign of an amount, from what stood around its currency and inside it. Null when two signs
 * are there, or brackets inside a sign, or the sign says the opposite of the CR or DR mark.
 */
export function readSign(
  outer: SignedText,
  inner: SignedText | null,
  marked: Direction | null,
): { isNegative: boolean } | null {
  const signs = [...outer.signs, ...(inner?.signs ?? [])];
  if (signs.length > 1) return null;
  if (inner?.brackets && (outer.brackets || outer.signs.length > 0)) return null;
  const plus = signs[0] === '+';
  const isNegative = outer.brackets || (inner?.brackets ?? false) || (signs.length > 0 && !plus);
  if ((marked === 'inflow' && isNegative) || (marked === 'outflow' && plus)) return null;
  return { isNegative };
}
