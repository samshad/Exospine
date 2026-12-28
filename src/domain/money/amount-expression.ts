import { err, ok, type Result } from '../result';
import type { CurrencyInfo } from './currency-registry';
import { MAX_MINOR_UNITS, type MinorUnits } from './money';
import { DEFAULT_MARKS, parseAmount, typedAmountDigits, type NumberMarks } from './amount-text';

export type ExpressionError =
  | 'empty'
  | 'not-a-number'
  | 'divide-by-zero'
  | 'too-many-decimals'
  | 'not-above-zero'
  | 'too-large';

export interface ExpressionValue {
  readonly amount: MinorUnits;
  readonly isExpression: boolean;
}

/** No longer text is an amount. */
export const MAX_EXPRESSION_LENGTH = 100;
/** The calculator signs the amount field takes (03 Entry editor); the hyphen first, for patterns. */
export const CALCULATOR_SIGNS = '-+\u2212*xX\u00d7/\u00f7()';

/** A person may choose a sign such as "x" as a mark; then it belongs to the number. */
function isSign(char: string, { decimal, thousands }: NumberMarks): boolean {
  return CALCULATOR_SIGNS.includes(char) && char !== decimal && char !== thousands;
}

/** An exact fraction; the denominator is always above zero. */
interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}

class Failure extends Error {
  readonly code: ExpressionError;
  constructor(code: ExpressionError) {
    super(code);
    this.code = code;
  }
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

function fraction(n: bigint, d: bigint): Fraction {
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** Recursive-descent parser over exact fractions. */
class Parser {
  private pos = 0;
  private readonly text: string;
  private readonly marks: NumberMarks;
  constructor(text: string, marks: NumberMarks) {
    this.text = text;
    this.marks = marks;
  }

  parse(): Fraction {
    const value = this.sum();
    if (this.pos < this.text.length) throw new Failure('not-a-number');
    return value;
  }

  /** The next character that is no space. */
  private peek(): string {
    while (/\s/.test(this.text.charAt(this.pos))) this.pos++;
    return this.text.charAt(this.pos);
  }

  private sum(): Fraction {
    let left = this.product();
    for (;;) {
      const c = this.peek();
      if (c === '+') {
        this.pos++;
        const r = this.product();
        left = fraction(left.n * r.d + r.n * left.d, left.d * r.d);
      } else if (c === '-' || c === '\u2212') {
        this.pos++;
        const r = this.product();
        left = fraction(left.n * r.d - r.n * left.d, left.d * r.d);
      } else return left;
    }
  }

  private product(): Fraction {
    let left = this.unary();
    for (;;) {
      const c = this.peek();
      if (c !== '' && '*xX\u00d7'.includes(c)) {
        this.pos++;
        const r = this.unary();
        left = fraction(left.n * r.n, left.d * r.d);
      } else if (c === '/' || c === '\u00f7') {
        this.pos++;
        const r = this.unary();
        if (r.n === 0n) throw new Failure('divide-by-zero');
        const sign = r.n < 0n ? -1n : 1n;
        left = fraction(left.n * r.d * sign, left.d * r.n * sign);
      } else return left;
    }
  }

  private unary(): Fraction {
    const c = this.peek();
    if (c === '-' || c === '\u2212') {
      this.pos++;
      const v = this.unary();
      return { n: -v.n, d: v.d };
    }
    return this.atom();
  }

  private atom(): Fraction {
    if (this.peek() === '(') {
      this.pos++;
      const v = this.sum();
      if (this.peek() !== ')') throw new Failure('not-a-number');
      this.pos++;
      return v;
    }
    return this.number();
  }

  /** All up to the next calculator sign, read by the same rule as a number that stands alone. */
  private number(): Fraction {
    const start = this.pos;
    while (this.pos < this.text.length && !isSign(this.text.charAt(this.pos), this.marks))
      this.pos++;
    const digits = typedAmountDigits(this.text.slice(start, this.pos).trim(), this.marks);
    if (digits === null) throw new Failure('not-a-number');
    return fraction(BigInt(digits.whole + digits.fraction), 10n ** BigInt(digits.fraction.length));
  }
}

function evaluate(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks,
  allowZero: boolean,
): ExpressionValue {
  const value = new Parser(text, marks).parse();
  const scaled = value.n * 10n ** BigInt(currency.exponent);
  if (scaled % value.d !== 0n) throw new Failure('too-many-decimals');
  const units = scaled / value.d;
  if (units < 0n || (units === 0n && !allowZero)) throw new Failure('not-above-zero');
  if (units > BigInt(MAX_MINOR_UNITS)) throw new Failure('too-large');
  return { amount: Number(units) as MinorUnits, isExpression: true };
}

/** A leading minus is a negative amount only when the rest reads as a number. */
function negativeError(text: string, currency: CurrencyInfo, marks: NumberMarks): ExpressionError {
  const rest = parseAmount(text.slice(1), currency, marks);
  if (rest.ok) return 'not-above-zero';
  return rest.error === 'empty' || rest.error === 'negative' ? 'not-a-number' : rest.error;
}

/** Drops one leading plus, as a copied "+12.50" has; a plus before another sign or nothing stays. */
function withoutLeadingPlus(text: string): string {
  if (!text.startsWith('+')) return text;
  const rest = text.slice(1).trimStart();
  return rest === '' || '+-\u2212'.includes(rest.charAt(0)) ? text : rest;
}

/**
 * A single number above zero in brackets, "(12.34)", as banks write a negative amount. Brackets
 * with a calculator sign inside or outside them are a sum.
 */
export function isBracketedNegative(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks,
): boolean {
  const outer = withoutLeadingPlus(text.trim());
  let inner = outer;
  while (inner.startsWith('(') && inner.endsWith(')')) inner = inner.slice(1, -1).trim();
  if (inner === outer) return false;
  const number = parseAmount(inner, currency, marks);
  return number.ok && number.value > 0;
}

/**
 * Turns typed text, which may be a sum such as `12.50+3.20`, into Minor Units.
 * The work is exact (no rounding, ADR 0002); a result that is not a whole
 * number of Minor Units is refused. A zero result is refused unless
 * `allowZero` is set.
 */
export function evaluateAmountExpression(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks = DEFAULT_MARKS,
  options: { readonly allowZero?: boolean } = {},
): Result<ExpressionValue, ExpressionError> {
  if (text.length > MAX_EXPRESSION_LENGTH) return err('not-a-number');
  const trimmed = withoutLeadingPlus(text.trim());
  if (isBracketedNegative(trimmed, currency, marks)) return err('not-above-zero');
  const isSum = Array.from(trimmed.slice(1)).some((c) => isSign(c, marks));
  if (!isSum) {
    const r = parseAmount(trimmed, currency, marks);
    if (!r.ok)
      return err(r.error === 'negative' ? negativeError(trimmed, currency, marks) : r.error);
    if (r.value < 0 || (r.value === 0 && options.allowZero !== true)) return err('not-above-zero');
    return ok({ amount: r.value, isExpression: false });
  }
  try {
    return ok(evaluate(trimmed, currency, marks, options.allowZero === true));
  } catch (e) {
    if (e instanceof Failure) return err(e.code);
    throw e;
  }
}
