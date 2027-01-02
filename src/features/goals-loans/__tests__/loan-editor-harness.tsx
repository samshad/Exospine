import { FormattingContext } from '@/components/domain';
import {
  type Account,
  type Book,
  type Category,
  type CurrencyCode,
  type Loan,
  type LoanId,
  type LoanSums,
  NO_CATEGORY_HELP,
  type TouchedField,
} from '@/domain';
import { useMemo, useState } from 'react';

import { book, BOOK, FORMATTING, TODAY, usd } from './loan-fixtures';

import { LoanEditorFields } from '../components/LoanEditorFields';
import { buildLoan, type LoanEditorData, loanFormErrors, loanLocks } from '../model/loan-editor';
import {
  countedChoice,
  isLoanFormDirty,
  type LoanForm,
  newLoanForm,
  openedCategoryIds,
} from '../model/loan-form';

export interface HarnessOptions {
  accounts?: Account[];
  categories?: Category[];
  books?: Book[];
  initial?: Partial<LoanForm>;
  stored?: Loan | null;
  hasPayments?: boolean;
  sums?: LoanSums;
  currencies?: CurrencyCode[];
  suggestions?: { source: string[]; product: string[] };
  onData?: (data: LoanEditorData) => void;
}

/** A stateful stand-in for the F3 hook: the form, the touched set and the derived data. */
export function LoanEditorHarness(options: HarnessOptions) {
  const start = useMemo(
    () => ({ ...newLoanForm({ currency: usd, bookId: BOOK, today: TODAY }), ...options.initial }),
    [options.initial],
  );
  const [raw, setRaw] = useState<LoanForm>(start);
  const [touched, setTouched] = useState<ReadonlySet<TouchedField>>(new Set());
  const [leftPayEach, setLeftPayEach] = useState(false);
  const stored = options.stored ?? null;
  const info = FORMATTING.findCurrency(usd);
  const built = buildLoan(raw, {
    stored,
    newId: 'new' as LoanId,
    info,
    marks: FORMATTING.marks,
    settings: FORMATTING.settings,
    accounts: options.accounts ?? [],
    books: options.books ?? [book()],
    sums: options.sums ?? null,
  });
  const quietPayment =
    raw.startMode === 'account' && !leftPayEach && built.form.payEachText !== start.payEachText;
  const worded = {
    'payment-below-share': built.payEachText,
    'interest-category-required': built.interestCategoryText,
  };
  const noop = () => undefined;
  const data = {
    title: 'New loan',
    loadFailed: false,
    status: 'ready',
    form: built.form,
    errors: loanFormErrors(
      built.problems,
      touched,
      built.form,
      built.floorText,
      options.sums?.paymentsMade ?? 0,
      worded,
      quietPayment,
    ),
    currency: info,
    currencies: options.currencies ?? [usd],
    accounts: options.accounts ?? [],
    books: [],
    categories: options.categories ?? [],
    offered: options.categories ?? [],
    openedCategoryIds: openedCategoryIds(start),
    help: NO_CATEGORY_HELP,
    counted: countedChoice(built.form, options.categories ?? []),
    suggestions: options.suggestions ?? { source: [], product: [] },
    today: TODAY,
    locks: loanLocks(stored, options.hasPayments ?? false),
    editing: stored !== null,
    preview: built.preview,
    paymentHint: built.paymentHint,
    invalid: built.problems.length > 0,
    dirty: isLoanFormDirty(raw, start),
    change: (patch: Partial<LoanForm>) => {
      setRaw((current) => ({ ...current, ...patch }));
    },
    touch: (field: TouchedField) => {
      setTouched((current) => new Set(current).add(field));
    },
    leavePayEach: () => {
      setLeftPayEach(true);
    },
    save: noop,
    saving: false,
    cancel: noop,
    discard: { open: false, saving: false, keepEditing: noop, discard: noop },
    archive: {
      archived: false,
      busy: false,
      toggle: noop,
      archive: { open: false, name: '', message: '', busy: false, onConfirm: noop, onClose: noop },
      restore: {
        open: false,
        name: '',
        message: '',
        busy: false,
        today: TODAY,
        firstOn: TODAY,
        onFirstOn: noop,
        onWithPlan: noop,
        onWithoutPlan: noop,
        onClose: noop,
      },
    },
    remove: {
      run: noop,
      cantDelete: {
        open: false,
        title: '',
        message: '',
        canArchiveInstead: true,
        onClose: noop,
        onArchiveInstead: noop,
      },
    },
  } as unknown as LoanEditorData;
  options.onData?.(data);
  return (
    <FormattingContext.Provider value={FORMATTING}>
      <LoanEditorFields data={data} />
    </FormattingContext.Provider>
  );
}
