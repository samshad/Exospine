import { AccountPicker, BookPicker, CategoryPicker } from '@/components/domain';
import type { Account } from '@/domain';
import { CHOOSE_CATEGORY_TEXT, NO_CATEGORY_TEXT } from '@/domain/loans/loan-interest-text';
import { ACCOUNT_PLACEHOLDER } from '@/domain/loans/loan-pay-text';
import { SegmentedControl } from '@/components/ui/segmented-control';

import type { LoanEditorData } from '../model/loan-editor';
import { accountPatch, startModePatch } from '../model/loan-form';
import {
  ACCOUNT_LABEL,
  COUNT_UNDER_LABEL,
  CURRENCY_LABEL,
  LOCK_NOTE,
  NO_ACCOUNT_NOTE,
  ROW_LOCK_NOTE,
  START_QUESTION,
  STAYS_IN_ACCOUNT_NOTE,
  countsAsText,
} from '../model/loan-messages';
import { EditorTopActions } from './EditorTopActions';
import { LoanActionDialogs } from './LoanActionDialogs';
import { LoanBasicsFields } from './LoanBasicsFields';
import { LoanMoreOptions } from './LoanMoreOptions';
import { LoanRepayFields } from './LoanRepayFields';
import { LoanTaxFields } from './LoanTaxFields';
import { LoanTaxGoneLine } from './LoanTaxGoneLine';

const errorProp = (error: string | undefined) => (error === undefined ? {} : { error });

/** The Loan's Account where no other one can be picked, with why when there is a note. */
function ReadOnlyAccount({ account, note }: { account: Account; note?: string }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{ACCOUNT_LABEL}</span>
      <p className="text-base" data-testid="loan-account-readonly">
        {account.name} · {account.currency}
      </p>
      {note !== undefined && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

/**
 * The Account the money went into or came from; picking one sets the Loan's currency (03 §2.5.15
 * field 6: an account picker or Currency pills). Once the Loan has payments it shows read-only.
 */
function LoanAccountField({ data }: { data: LoanEditorData }) {
  const { form, change, locks, errors } = data;
  // Open Accounts only; where the currency is fixed, only those in the Loan's currency.
  const oneCurrency = locks.start || data.rowLocked;
  const open = data.accounts.filter(
    (account) => !account.isClosed && (!oneCurrency || account.currency === form.currency),
  );
  const chosen = data.accounts.find((account) => account.id === form.accountId);
  if (locks.start && chosen !== undefined) {
    return <ReadOnlyAccount account={chosen} note={STAYS_IN_ACCOUNT_NOTE} />;
  }
  if (open.length === 0) {
    if (data.rowLocked && chosen !== undefined) return <ReadOnlyAccount account={chosen} />;
    return <p className="text-sm text-muted-foreground">{NO_ACCOUNT_NOTE}</p>;
  }
  return (
    <AccountPicker
      accounts={open}
      value={form.accountId}
      label={ACCOUNT_LABEL}
      {...errorProp(errors.account)}
      placeholder={ACCOUNT_PLACEHOLDER}
      onChange={(accountId) => {
        change(accountPatch(open, accountId));
      }}
    />
  );
}

/** A No-account Loan: its currency pills and the Category its payments count under. */
function LoanCountedFields({ data }: { data: LoanEditorData }) {
  const { form, change, locks, errors } = data;
  const current = form.currency ?? data.currencies[0] ?? null;
  const { kind, hasCategory } = data.counted;
  return (
    <>
      {data.currencies.length > 1 && current !== null && (
        <SegmentedControl
          label={CURRENCY_LABEL}
          options={data.currencies.map((code) => ({ value: code, label: code }))}
          value={current}
          disabled={locks.start || data.rowLocked}
          onChange={(currency) => {
            change({ currency });
          }}
        />
      )}
      <div className="space-y-1.5">
        <p className="text-sm text-muted-foreground">{countsAsText(form.direction)}</p>
        <span className="text-sm font-medium">{COUNT_UNDER_LABEL}</span>
        {hasCategory ? (
          <>
            <CategoryPicker
              categories={data.categories}
              kind={kind}
              {...errorProp(errors.category)}
              value={form.countedCategoryId}
              help={data.help}
              keep={data.openedCategoryIds}
              level="main"
              onChange={(countedCategoryId) => {
                change({ countedCategoryId });
              }}
            />
            {form.countedCategoryId === null && errors.category === undefined && (
              <p className="text-sm text-muted-foreground">{CHOOSE_CATEGORY_TEXT}</p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{NO_CATEGORY_TEXT}</p>
        )}
      </div>
    </>
  );
}

/** Where the money started: the question, the Account or the currency and counted Category, Book. */
function LoanOriginFields({ data }: { data: LoanEditorData }) {
  const { form, change, locks, errors } = data;
  const question = START_QUESTION[form.direction];
  const bookId = form.bookId ?? data.books[0]?.id ?? null;
  return (
    <>
      <SegmentedControl
        label={question.label}
        options={[
          { value: 'account', label: question.account },
          { value: 'none', label: question.none },
        ]}
        value={form.startMode}
        disabled={locks.start || data.rowLocked}
        onChange={(startMode) => {
          change(startModePatch(data.accounts, form, startMode));
        }}
      />
      <LoanTaxGoneLine data={data} under="startMode" />
      {form.startMode === 'account' ? (
        <LoanAccountField data={data} />
      ) : (
        <LoanCountedFields data={data} />
      )}
      {bookId !== null && (
        <BookPicker
          allowFollow={false}
          books={data.books}
          {...errorProp(errors.book)}
          value={bookId}
          onChange={(next) => {
            change({ bookId: next });
          }}
        />
      )}
      <LoanTaxGoneLine data={data} under="bookId" />
      {(locks.start || data.rowLocked) && (
        <p className="text-sm text-muted-foreground">{locks.start ? LOCK_NOTE : ROW_LOCK_NOTE}</p>
      )}
    </>
  );
}

/** The whole Loan editor body: the top actions of a saved Loan, then the fields. */
export function LoanEditorFields({ data }: { data: LoanEditorData }) {
  return (
    <div className="flex flex-col gap-4">
      {data.editing && (
        <>
          <EditorTopActions
            saving={data.saving || data.archive.busy}
            onDelete={data.remove.run}
            archived={data.archive.archived}
            canToggle={data.archive.offered}
            onArchiveToggle={data.archive.toggle}
          />
          <LoanActionDialogs archive={data.archive} remove={data.remove} />
        </>
      )}
      <LoanBasicsFields data={data} />
      <LoanOriginFields data={data} />
      <LoanTaxFields data={data} />
      <LoanRepayFields data={data} />
      <LoanMoreOptions data={data} />
    </div>
  );
}
