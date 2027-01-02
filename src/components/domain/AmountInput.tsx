import {
  amountFieldText,
  evaluateAmountExpression,
  formatAmount,
  type CurrencyInfo,
  type Direction,
  type NumberMarks,
} from '@/domain';
import type { Ref } from 'react';
import { cn } from 'cn';

import { Input } from '../ui/input';
import { useFormatting } from './formatting-context';

interface AmountInputProps {
  id: string;
  value: string;
  onChange: (text: string) => void;
  currency: CurrencyInfo;
  /** The sign shown before the field; leave out for a field with no direction. */
  direction?: Direction;
  /** Defaults to "Amount". */
  label?: string;
  /** Accept 0 (a counted balance), so a sum to zero still shows its total. */
  allowZero?: boolean;
  /** Optional NumberMarks override; defaults to active FormattingContext marks. */
  marks?: NumberMarks;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
}

/** Where the cursor belongs in the rewritten text: behind the characters before it that stayed. */
function cursorAfter(raw: string, text: string, cursor: number): number {
  if (text.endsWith(raw)) return cursor + text.length - raw.length;
  const isSame = (a: string, b = '') => a === b || (/\s/.test(a) && /\s/.test(b));
  let place = 0;
  for (const char of raw.slice(0, cursor)) if (isSame(char, text[place])) place += 1;
  return place;
}

/** The big amount field: code prefix, direction sign, hint and a live total for sums. */
export function AmountInput({
  id,
  value,
  onChange,
  currency,
  direction,
  label = 'Amount',
  allowZero = false,
  marks: marksProp,
  error,
  inputRef,
  autoFocus = false,
}: AmountInputProps) {
  const { marks: contextMarks } = useFormatting();
  const marks = marksProp ?? contextMarks;
  const result = evaluateAmountExpression(value, currency, marks, { allowZero });
  const total =
    result.ok && result.value.isExpression
      ? formatAmount(result.value.amount, currency, marks)
      : null;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  // A currency with no decimals has nothing to hint at.
  const showHint = currency.exponent > 0;
  const describedBy = [showHint ? hintId : null, error === undefined ? null : errorId]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <span className="font-mono text-sm text-muted-foreground">{currency.code}</span>
        {direction !== undefined && (
          <span
            aria-hidden="true"
            className={cn(
              'text-2xl font-semibold',
              direction === 'inflow' ? 'text-primary' : 'text-foreground',
            )}
          >
            {direction === 'inflow' ? '+' : '\u2212'}
          </span>
        )}
        <Input
          id={id}
          ref={inputRef}
          autoFocus={autoFocus}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => {
            const { nativeEvent, target } = event;
            const isPasted =
              nativeEvent instanceof InputEvent &&
              /^insertFrom(Paste|Drop)$/.test(nativeEvent.inputType);
            const text = amountFieldText(target.value, isPasted ? '' : value, currency, marks);
            if (text !== target.value) {
              // Rewritten here, so that the cursor keeps its place instead of jumping to the end.
              const at = target.selectionEnd ?? target.value.length;
              const cursor = cursorAfter(target.value, text, at);
              target.value = text;
              target.setSelectionRange(cursor, cursor);
            }
            onChange(text);
          }}
          aria-invalid={error !== undefined}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          className="h-14 text-2xl font-semibold md:text-2xl"
        />
      </div>
      {showHint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          Use {marks.decimal} for decimals
        </p>
      )}
      {total !== null && <p className="text-sm font-medium">= {total}</p>}
      {error !== undefined && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
