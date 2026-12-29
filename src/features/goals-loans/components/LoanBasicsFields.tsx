import { TouchedAmountField } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { cn } from 'cn';

import type { LoanEditorData } from '../model/loan-editor';
import { suggestionPills } from '../model/loan-form';
import {
  AMOUNT_CLOSED_TEXT,
  BORROW_MORE_NOTE,
  DIRECTION_LABEL,
  DIRECTION_OPTIONS,
  LOAN_AMOUNT_LABEL,
  LOAN_NAME_HINT,
  LOAN_NAME_LABEL,
  PRODUCT_HINT,
  PRODUCT_LABEL,
  SOURCE_HINT,
  SOURCE_LABEL,
  START_GONE_TEXT,
} from '../model/loan-messages';
import { LoanTaxGoneLine } from './LoanTaxGoneLine';

/** An optional text field with its hint and the earlier values as pills. */
function TextWithPills(props: {
  id: string;
  label: string;
  hint: string;
  value: string;
  earlier: readonly string[];
  onChange: (text: string) => void;
}) {
  const pills = suggestionPills(props.earlier, props.value);
  return (
    <div className="space-y-1.5">
      <label htmlFor={props.id} className="text-sm font-medium">
        {props.label}
      </label>
      <Input
        id={props.id}
        maxLength={100}
        placeholder={props.hint}
        value={props.value}
        onChange={(event) => {
          props.onChange(event.target.value);
        }}
      />
      {pills.length > 0 && (
        <ul aria-label={`${props.label} suggestions`} className="flex flex-wrap gap-1.5">
          {pills.map((pill) => (
            <li key={pill}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-auto min-h-8 max-w-full text-left wrap-anywhere whitespace-normal"
                onClick={() => {
                  props.onChange(pill);
                }}
              >
                {pill}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The read-only amount where `LoanFixed.amountLocked` holds, with why it cannot be changed. An
 * error on the amount only colours that reason: its own text would ask for another amount.
 */
function LockedAmount(props: { text: string; reason: string; invalid: boolean }) {
  const { text, reason, invalid } = props;
  return (
    <>
      <span className="text-sm font-medium">{LOAN_AMOUNT_LABEL}</span>
      <p className="text-base" data-testid="loan-amount-readonly">
        {text}
      </p>
      <p className={cn('text-sm', invalid ? 'text-destructive' : 'text-muted-foreground')}>
        {reason}
      </p>
    </>
  );
}

/** Direction, name, amount, Source and Product (stories 61, 72). */
export function LoanBasicsFields({ data }: { data: LoanEditorData }) {
  const { form, change, errors, currency } = data;
  return (
    <>
      <SegmentedControl
        label={DIRECTION_LABEL}
        options={DIRECTION_OPTIONS}
        value={form.direction}
        disabled={data.locks.start || data.rowLocked}
        onChange={(direction) => {
          // Each Category's kind follows the direction, so an old pick no longer fits. The side
          // already chosen calls this too, and keeps the interest Category and "You pay each time".
          change({
            direction,
            countedCategoryId: null,
            ...(direction !== form.direction && { interestCategoryId: null, payEachText: '' }),
          });
        }}
      />
      <LoanTaxGoneLine data={data} under="direction" />
      <div className="space-y-1.5">
        <label htmlFor="loan-name" className="text-sm font-medium">
          {LOAN_NAME_LABEL}
        </label>
        <Input
          id="loan-name"
          autoFocus
          autoCapitalize="words"
          maxLength={100}
          placeholder={LOAN_NAME_HINT}
          value={form.name}
          aria-invalid={errors.name === undefined ? undefined : true}
          aria-describedby={errors.name === undefined ? undefined : 'loan-name-error'}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
          onBlur={() => {
            data.touch('name');
          }}
        />
        {errors.name !== undefined && (
          <p id="loan-name-error" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>
      {currency !== null && (
        <div className="space-y-1.5">
          {data.amountLocked ? (
            <LockedAmount
              text={form.amountText}
              reason={data.startGone ? START_GONE_TEXT : AMOUNT_CLOSED_TEXT}
              invalid={errors.amount !== undefined}
            />
          ) : (
            <TouchedAmountField
              id="loan-amount"
              label={LOAN_AMOUNT_LABEL}
              value={form.amountText}
              currency={currency}
              error={errors.amount}
              onChange={(amountText) => {
                change({ amountText });
              }}
              onTouch={() => {
                data.touch('amount');
              }}
            />
          )}
          {data.editing && form.startMode === 'account' && (
            <p className="text-sm text-muted-foreground">{BORROW_MORE_NOTE}</p>
          )}
        </div>
      )}
      <TextWithPills
        id="loan-source"
        label={SOURCE_LABEL}
        hint={SOURCE_HINT}
        value={form.source}
        earlier={data.suggestions.source}
        onChange={(source) => {
          change({ source });
        }}
      />
      <TextWithPills
        id="loan-product"
        label={PRODUCT_LABEL}
        hint={PRODUCT_HINT}
        value={form.product}
        earlier={data.suggestions.product}
        onChange={(product) => {
          change({ product });
        }}
      />
    </>
  );
}
