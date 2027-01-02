import { DateField, EditorDialog, SelectField, TouchedAmountField } from '@/components/domain';
import { KeptLine } from '@/components/domain/KeptLine';
import { LoanInterestFields, OverLeftButton } from '@/components/domain/LoanInterestFields';
import { ACCOUNT_PLACEHOLDER, LOAN_LOAD_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { SelectItem } from '@/components/ui/select';
import { NO_CATEGORY_HELP } from '@/domain';
import { useRef } from 'react';

import { NO_ACCOUNT_TEXT } from '../model/loan-action-text';
import type { LoanActionData } from '../model/loan-payment-form';

/** The picker's stand-in for "no Account": a select value cannot be empty. */
const NONE = 'no-account';
const ERROR = 'text-sm text-destructive';

/** The picker's value: No account, an offered Account, or empty (its placeholder) for one that closed. */
function pickerValue({ accountId, offered }: NonNullable<LoanActionData['view']>): string {
  if (accountId === null) return NONE;
  return offered.some((account) => account.id === accountId) ? accountId : '';
}

/**
 * The one dialog behind Collect payment, Pay loan, Lend more and Borrow more (03 §2.5.9), in the
 * editor shell. The fields stack full width and the footer buttons stack below the small
 * breakpoint; nothing is hidden. A payment on an Account Loan also asks for its interest.
 */
export function LoanActionDialog({ data }: { data: LoanActionData }) {
  const { words, view, form } = data;
  const formRef = useRef<HTMLFormElement>(null);
  const interestRef = useRef<HTMLInputElement>(null);
  const interest = view?.interest?.shown === true ? view.interest : null;
  const changeInterest = (interestText: string) => {
    data.change({ interestText });
  };
  return (
    <EditorDialog
      title={words.title}
      loadFailed={data.status === 'error' ? LOAN_LOAD_FAILED_TEXT : null}
      closeLabel="Close"
      editor={data}
      saveBlocked={data.held || !view?.canSave}
      submitLabel={words.submit}
      formRef={formRef}
      fallbackFocus="#loan-action-amount"
    >
      {view !== null && (
        <>
          <TouchedAmountField
            id="loan-action-amount"
            value={form.amountText}
            currency={data.info}
            error={view.amountError ?? data.saveError ?? undefined}
            onChange={(amountText) => {
              data.change({ amountText });
            }}
            onTouch={data.touch}
          />
          {interest !== null && (
            <>
              {interest.question !== null && (
                <OverLeftButton
                  fill={interest.question.fill}
                  inputRef={interestRef}
                  disabled={data.saving || data.held}
                  onFill={changeInterest}
                />
              )}
              <LoanInterestFields
                id="loan-action-interest"
                inputRef={interestRef}
                view={interest}
                text={form.interestText}
                currency={data.info}
                categories={data.categories}
                help={NO_CATEGORY_HELP}
                onTextChange={changeInterest}
                onCategoryChange={(interestCategoryId) => {
                  data.change({ interestCategoryId });
                }}
                onTouch={data.touch}
              />
            </>
          )}
          <SelectField
            label={words.accountLabel}
            placeholder={ACCOUNT_PLACEHOLDER}
            value={pickerValue(view)}
            error={view.accountError ?? undefined}
            onValueChange={(id) => {
              const chosen = view.offered.find((account) => account.id === id);
              data.change({ accountId: chosen?.id ?? null });
            }}
          >
            <SelectItem value={NONE}>{NO_ACCOUNT_TEXT}</SelectItem>
            {view.offered.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {account.name} · {account.currency}
              </SelectItem>
            ))}
          </SelectField>
          <div className="flex flex-col gap-1.5">
            <DateField
              value={form.date}
              today={data.today}
              onChange={(date) => {
                data.change({ date });
              }}
            />
            {view.dateError !== null && <p className={ERROR}>{view.dateError}</p>}
          </div>
          <KeptLine kept={data.kept} unsavedCount={data.unsavedCount} />
        </>
      )}
    </EditorDialog>
  );
}

/** Collect payment (Lent) or Pay loan (Borrowed) over the Loan page. */
export function LoanPaymentDialog({ data }: { data: LoanActionData }) {
  return <LoanActionDialog data={data} />;
}
