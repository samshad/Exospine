import { DateField } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { EVERY_LABEL, UNIT_LABEL, UNIT_LABELS } from '@/shared/lib/repeat-texts';
import { keepsStoredPayment, type RepeatUnit } from '@/domain';

import { TERM_PRESETS, isMonthlyPlan, showsTerm } from '../model/installment-form';
import type { LoanEditorData } from '../model/loan-editor';
import { planKindPatch } from '../model/loan-form';
import {
  COUNT_LABEL,
  CUSTOM_TERM_LABEL,
  CUSTOM_TERM_TEXT,
  FIRST_DUE_LABEL,
  FIRST_DUE_LOCKED_TEXT,
  PAST_PAYMENTS_NOTE,
  PLAN_OPTIONS,
  RECALCULATE_TEXT,
  REPAID_LABEL,
  TERM_LABEL,
  paymentLabel,
  termText,
} from '../model/loan-messages';
import { LoanInterestCategoryField } from './LoanInterestCategoryField';
import { LoanPayEachField } from './LoanPayEachField';

const UNITS: RepeatUnit[] = ['daily', 'weekly', 'monthly', 'yearly'];

function Err({ text }: { text: string | undefined }) {
  return text === undefined ? null : <p className="text-sm text-destructive">{text}</p>;
}

function TermFields({ data }: { data: LoanEditorData }) {
  const { form, change, errors } = data;
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{TERM_LABEL}</span>
      <div className="flex flex-wrap gap-1.5">
        {TERM_PRESETS.map((months) => (
          <Button
            key={months}
            type="button"
            size="sm"
            variant={form.termChoice === months ? 'default' : 'outline'}
            aria-pressed={form.termChoice === months}
            onClick={() => {
              change({ termChoice: form.termChoice === months ? null : months });
            }}
          >
            {termText(months)}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant={form.termChoice === 'custom' ? 'default' : 'outline'}
          aria-pressed={form.termChoice === 'custom'}
          onClick={() => {
            change({ termChoice: form.termChoice === 'custom' ? null : 'custom' });
          }}
        >
          {CUSTOM_TERM_TEXT}
        </Button>
      </div>
      {form.termChoice === 'custom' && (
        <Input
          aria-label={CUSTOM_TERM_LABEL}
          inputMode="numeric"
          value={form.customTermText}
          onChange={(event) => {
            change({ customTermText: event.target.value });
          }}
        />
      )}
      <Err text={errors.term} />
    </div>
  );
}

/** How the Loan is repaid: Flexible, or Installments with Term, count, dates, interval, payment. */
export function LoanRepayFields({ data }: { data: LoanEditorData }) {
  const { form, change, errors } = data;
  return (
    <>
      <SegmentedControl
        label={REPAID_LABEL}
        options={PLAN_OPTIONS}
        value={form.planKind}
        onChange={(planKind) => {
          change(planKindPatch(planKind));
        }}
      />
      {form.planKind === 'flexible' && <LoanInterestCategoryField data={data} />}
      {form.planKind === 'installments' && (
        <>
          {showsTerm(form) && <TermFields data={data} />}
          <div className="space-y-1.5">
            <label htmlFor="loan-count" className="text-sm font-medium">
              {COUNT_LABEL}
            </label>
            <Input
              id="loan-count"
              inputMode="numeric"
              value={form.countText}
              onChange={(event) => {
                // Typing the count by hand drops the Term that had set it.
                change({ countText: event.target.value, termChoice: null });
              }}
            />
            <Err text={errors.count} />
          </div>
          <DateField
            label={FIRST_DUE_LABEL}
            value={form.firstDueDate}
            today={data.today}
            disabled={data.locks.firstDue}
            error={errors.firstDue ?? null}
            onChange={(firstDueDate) => {
              change({ firstDueDate });
            }}
          />
          {data.locks.firstDue && (
            <p className="text-sm text-muted-foreground">{FIRST_DUE_LOCKED_TEXT}</p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="loan-every" className="text-sm font-medium">
              {EVERY_LABEL}
            </label>
            <Input
              id="loan-every"
              inputMode="numeric"
              value={form.everyText}
              onChange={(event) => {
                change({ everyText: event.target.value });
              }}
            />
            <SegmentedControl
              label={UNIT_LABEL}
              options={UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit] }))}
              value={form.unit}
              onChange={(unit) => {
                change({ unit, termChoice: unit === 'monthly' ? form.termChoice : null });
              }}
            />
            <Err text={errors.every} />
          </div>
          {keepsStoredPayment(form) ? (
            <LoanPayEachField data={data} />
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="loan-payment" className="text-sm font-medium">
                {paymentLabel(form.direction, isMonthlyPlan(form))}
              </label>
              <div className="flex gap-2">
                <Input
                  id="loan-payment"
                  inputMode="decimal"
                  value={form.paymentText}
                  onChange={(event) => {
                    const paymentText = event.target.value;
                    change({ paymentText, paymentManual: paymentText.trim() !== '' });
                  }}
                />
                {form.paymentManual && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      change({ paymentManual: false, paymentText: '' });
                    }}
                  >
                    {RECALCULATE_TEXT}
                  </Button>
                )}
              </div>
              <Err text={errors.payment} />
              {data.paymentHint !== null && (
                <p className="text-sm text-muted-foreground">{data.paymentHint}</p>
              )}
            </div>
          )}
          <LoanInterestCategoryField data={data} />
          {data.preview !== null && (
            <p className="text-sm text-muted-foreground" data-testid="installment-preview">
              {data.preview}
            </p>
          )}
          {data.editing && <p className="text-sm text-muted-foreground">{PAST_PAYMENTS_NOTE}</p>}
        </>
      )}
    </>
  );
}
