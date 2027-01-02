import type { Category, CategoryHelp, CategoryId, CurrencyInfo } from '@/domain';
import type { LoanInterestView } from '@/domain/loans/loan-interest-form';
import {
  COUNT_AS_INTEREST_TEXT,
  INTEREST_LABEL,
  INTEREST_UNDER_LABEL,
} from '@/domain/loans/loan-interest-text';
import type { Ref, RefObject } from 'react';

import { Button } from '../ui/button';
import { CategoryPicker } from './CategoryPicker';
import { TouchedAmountField } from './TouchedAmountField';

interface LoanInterestFieldsProps {
  id: string;
  inputRef: Ref<HTMLInputElement>;
  view: LoanInterestView;
  text: string;
  currency: CurrencyInfo;
  categories: readonly Category[];
  help: CategoryHelp;
  onTextChange: (text: string) => void;
  onCategoryChange: (id: CategoryId) => void;
  /** Called when focus leaves the interest field. */
  onTouch?: () => void;
}

/**
 * The interest field of a Loan payment, its line and its Category picker, as `view` says. The caller
 * decides whether to draw it, and shows the view's question under its own field.
 * Import this file by its path, not through the barrel, so it stays out of the main chunk.
 */
export function LoanInterestFields({
  id,
  inputRef,
  view,
  text,
  currency,
  categories,
  help,
  onTextChange,
  onCategoryChange,
  onTouch,
}: LoanInterestFieldsProps) {
  const { error, line, category } = view;
  return (
    <div className="min-w-0">
      <TouchedAmountField
        id={id}
        inputRef={inputRef}
        label={INTEREST_LABEL}
        value={text}
        currency={currency}
        error={error ?? undefined}
        onChange={onTextChange}
        {...(onTouch === undefined ? {} : { onTouch })}
      />
      {/* Always in the page, so that a screen reader hears each change. */}
      <p role="status" className="mt-1.5 text-sm wrap-anywhere text-muted-foreground empty:mt-0">
        {line}
      </p>
      {category !== null && (
        <div className="mt-4">
          <CategoryPicker
            label={INTEREST_UNDER_LABEL}
            categories={categories}
            help={help}
            level="main"
            kind={category.kind}
            value={category.value}
            {...(category.error === null ? {} : { error: category.error })}
            onChange={onCategoryChange}
          />
        </div>
      )}
    </div>
  );
}

interface OverLeftButtonProps {
  /** The interest that fits, ready for the interest field. */
  fill: string;
  inputRef: RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onFill: (text: string) => void;
}

/** The answer "yes" to the question for a payment above what is left. It saves nothing. */
export function OverLeftButton({ fill, inputRef, disabled, onFill }: OverLeftButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-auto min-h-9 max-w-full text-left whitespace-normal"
      disabled={disabled}
      onClick={() => {
        onFill(fill);
        inputRef.current?.focus();
      }}
    >
      {COUNT_AS_INTEREST_TEXT}
    </Button>
  );
}
