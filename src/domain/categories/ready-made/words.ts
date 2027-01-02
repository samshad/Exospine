import { foldText } from '../../text/fold';

/** A word as typed, beside its simple singular. */
export interface Word {
  readonly typed: string;
  readonly single: string;
}

const APOSTROPHES = /['’‘ʼ`´]/g;
const SMALL_WORDS = new Set(['and', 'or', 'the', 'a', 'of', 'for', 'to', 'in', 'my', 'on']);

/** Folded and without apostrophes, so that "Children's" and "childrens" are one text. */
export const plainText = (text: string): string => foldText(text).replace(APOSTROPHES, '');

/** Singular and plural give the same word. */
function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('ie')) return `${word.slice(0, -2)}y`;
  // "buses" and "bonuses", but not "houses".
  if (/^(bus|gas|.+[nprt]us)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 4 && /(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (/^(bus|gas|gis|irs|.+[nprt]us|.*ss)$/.test(word)) return word;
  return word.length > 2 && word.endsWith('s') ? word.slice(0, -1) : word;
}

/** The words of a text; the small words count only when there is nothing else. */
export function splitWords(text: string): Word[] {
  const all = plainText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
  const telling = all.filter((word) => !SMALL_WORDS.has(word));
  return (telling.length > 0 ? telling : all).map((typed) => ({ typed, single: singular(typed) }));
}

export const sameWord = (a: Word, b: Word): boolean => a.single === b.single;

/** Only what was typed begins a word: the singular "pet" of "pets" must not begin "petrol". */
export const beginsWord = (start: Word, word: Word): boolean => word.typed.startsWith(start.typed);

/** One letter added, left out or changed, or two neighbours swapped, in words of four or more. */
function isOneSlip(a: string, b: string): boolean {
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

export const nearWord = (a: Word, b: Word): boolean =>
  isOneSlip(a.typed, b.typed) || isOneSlip(a.single, b.single);
