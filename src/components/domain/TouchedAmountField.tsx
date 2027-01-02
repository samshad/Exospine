import { amountMessage, evaluateAmountExpression, type CurrencyInfo } from '@/domain';
import { type Ref, useState } from 'react';

import { AmountInput } from './AmountInput';
import { useFormatting } from './formatting-context';

interface TouchedAmountFieldProps {
  id: string;
  value: string;
  currency: CurrencyInfo;
  /** Defaults to the AmountInput label ("Amount"). */
  label?: string;
  /** Gives way to the reason when the text is no amount. */
  error?: string | undefined;
  onChange: (text: string) => void;
  /** Called when focus leaves the field, so the editor can start showing its error. */
  onTouch?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
}

/**
 * An editor's amount field that reports when it was left (blur), with the label and error as props.
 * Once left, or once the editor gives an error, it says itself why its text is no amount; empty and
 * zero stay the editor's to explain.
 */
export function TouchedAmountField({
  id,
  value,
  currency,
  label,
  error,
  onChange,
  onTouch,
  inputRef,
  autoFocus = false,
}: TouchedAmountFieldProps) {
  const { marks } = useFormatting();
  const [wasLeft, setWasLeft] = useState(false);
  const read = evaluateAmountExpression(value, currency, marks);
  const isUnreadable = !read.ok && read.error !== 'empty' && read.error !== 'not-above-zero';
  const shown =
    (wasLeft || error !== undefined) && isUnreadable
      ? amountMessage(read.error, currency, marks)
      : error;
  return (
    <div
      onBlur={() => {
        setWasLeft(true);
        onTouch?.();
      }}
    >
      <AmountInput
        id={id}
        {...(label === undefined ? {} : { label })}
        value={value}
        currency={currency}
        {...(shown === undefined ? {} : { error: shown })}
        onChange={onChange}
        {...(inputRef === undefined ? {} : { inputRef })}
        autoFocus={autoFocus}
      />
    </div>
  );
}
