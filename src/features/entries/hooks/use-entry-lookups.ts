import {
  useAccounts,
  useArchivedGoals,
  useArchivedLoans,
  useBooks,
  useBudgets,
  useCategories,
  useCategoryHelp,
  useFinancedStartIds,
  useGoals,
  useLoans,
  useMainCurrency,
  usePrimaryAccountId,
  useRecentlyDeleted,
  useTaxEnabled,
  useTaxFilings,
  useTaxRates,
} from '@/db';
import {
  type Account,
  ALL_BOOKS_SCOPE,
  type Book,
  bookKindOf,
  type Budget,
  type Category,
  type CategoryHelp,
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type CurrencyRegistry,
  type Entry,
  type FormattingSettings,
  type Goal,
  kindOf,
  type NumberMarks,
  type TaxRateRecord,
} from '@/domain';
import { currencyRegistry, useFormatting, useOpenedOnToday } from '@/components/domain';
import { useMemo } from 'react';

import { currencyChoices } from '../model/currency-choices';
import type {
  SectionContext,
  SectionLoan,
  SectionStartContext,
} from '../model/sections/section-model';

/** The currency of an Account, or undefined when this app does not know it. */
export function accountCurrency(
  account: Account,
  registry: CurrencyRegistry = currencyRegistry,
): CurrencyInfo | undefined {
  const found = registry.find(account.currency);
  return found.ok ? found.value : undefined;
}

/** What a section starts from, and (once the currency is known) what it works with. */
export function sectionContexts(input: {
  /** The currency of a code, or undefined when this app does not know it. */
  optionalInfo: (code: CurrencyCode) => CurrencyInfo | undefined;
  marks: NumberMarks;
  settings: FormattingSettings;
  currency: CurrencyInfo | null;
  mainCurrency: CurrencyCode | null;
  choices: readonly CurrencyInfo[];
  accounts: readonly Account[];
  /** The day the editor opened on. */
  today: CivilDate;
  /** Every Budget, archived ones included; undefined until loaded. */
  budgets?: readonly Budget[] | undefined;
  /** Every Goal, archived ones included; undefined until loaded. */
  goals?: readonly Goal[] | undefined;
  /** The Goals in Recently Deleted by id; undefined until loaded. */
  binnedGoals?: ReadonlyMap<string, Pick<Goal, 'currency'>> | undefined;
  /** Every Loan, archived ones included, with what is left; undefined until loaded. */
  loans?: readonly SectionLoan[] | undefined;
  /** The ids of the Loans in Recently Deleted; undefined until loaded. */
  binnedLoanIds?: ReadonlySet<string> | undefined;
  /** Undefined until loaded. */
  categories?: readonly Category[] | undefined;
  help?: CategoryHelp | undefined;
  /** Every Tax Rate, archived ones included; undefined until loaded. */
  taxRates?: readonly TaxRateRecord[] | undefined;
  /** Whether the Tax switch is on; undefined until loaded. */
  taxEnabled?: boolean | undefined;
  /** Every Book; undefined until loaded. */
  books?: readonly Book[] | undefined;
}): { startCtx: Omit<SectionStartContext, 'isCopy'>; ctx: SectionContext | null } {
  const { optionalInfo, marks, currency } = input;
  const startCtx = { currencyByCode: optionalInfo, marks, today: input.today };
  if (currency === null) return { startCtx, ctx: null };
  return {
    startCtx,
    ctx: {
      currency,
      mainCurrency: input.mainCurrency,
      currencyChoices: input.choices,
      // As the save does (`entry-submit.ts`): an unknown code reads in the Entry's own currency.
      currencyByCode: (code) => optionalInfo(code) ?? currency,
      accounts: input.accounts,
      marks,
      settings: input.settings,
      today: input.today,
      ...(input.budgets === undefined ? {} : { budgets: input.budgets }),
      ...(input.goals === undefined ? {} : { goals: input.goals }),
      ...(input.binnedGoals === undefined ? {} : { binnedGoals: input.binnedGoals }),
      ...(input.loans && input.binnedLoanIds
        ? { loans: input.loans, binnedLoanIds: input.binnedLoanIds }
        : {}),
      ...(input.categories === undefined
        ? {}
        : { categories: input.categories, categoryKind: kindOf(input.categories) }),
      ...(input.help === undefined ? {} : { help: input.help }),
      ...(input.taxRates === undefined ? {} : { taxRates: input.taxRates }),
      ...(input.taxEnabled === undefined ? {} : { taxEnabled: input.taxEnabled }),
      ...(input.books === undefined ? {} : { bookKind: bookKindOf(input.books) }),
    },
  };
}

/** The Accounts, Main Currency and currencies both editors read, and the contexts the sections get. */
export function useEntryLookups(storedCurrency: CurrencyCode | undefined) {
  const { registry, marks, settings } = useFormatting();
  // One frozen `openedOn` for the form's defaults and the sections' `today`.
  const { today, openedOn } = useOpenedOnToday();
  const accounts = useAccounts();
  const budgets = useBudgets();
  const categories = useCategories();
  const openGoals = useGoals();
  const archivedGoals = useArchivedGoals();
  const goals = useMemo(
    () =>
      openGoals.data === undefined || archivedGoals.data === undefined
        ? undefined
        : [...openGoals.data, ...archivedGoals.data],
    [openGoals.data, archivedGoals.data],
  );
  // A binned Goal keeps its links (C4); the default window holds every item any Keep for keeps.
  const bin = useRecentlyDeleted();
  const binnedGoals = useMemo(
    () =>
      bin.data === undefined
        ? undefined
        : new Map<string, Goal>(
            bin.data.flatMap(({ itemId, payload }) =>
              payload.type === 'goal' ? [[itemId, payload.goal]] : [],
            ),
          ),
    [bin.data],
  );
  // A Loan of any Book fits the Entry (plan §3 rule 7).
  const openLoans = useLoans(ALL_BOOKS_SCOPE);
  const archivedLoans = useArchivedLoans(ALL_BOOKS_SCOPE);
  const loans = useMemo(
    () =>
      openLoans.data === undefined || archivedLoans.data === undefined
        ? undefined
        : [...openLoans.data, ...archivedLoans.data],
    [openLoans.data, archivedLoans.data],
  );
  const binnedLoanIds = useMemo(
    () =>
      bin.data === undefined
        ? undefined
        : new Set(bin.data.filter((item) => item.itemType === 'loan').map((item) => item.itemId)),
    [bin.data],
  );
  const mainCurrency = useMainCurrency();
  const primaryAccount = usePrimaryAccountId();
  // What the Tax section reads: every rate, the switch and each Book's kind.
  const taxRates = useTaxRates();
  const taxEnabled = useTaxEnabled();
  const books = useBooks();
  const filings = useTaxFilings();
  const financed = useFinancedStartIds();
  const accountList = useMemo(() => accounts.data ?? [], [accounts.data]);
  const lookup = (account: Account) => accountCurrency(account, registry);
  const optionalInfo = (code: CurrencyCode) => {
    const found = registry.find(code);
    return found.ok ? found.value : undefined;
  };
  // With no Account chosen, amounts use the Entry's own currency, else the Main Currency.
  const fallbackCode = storedCurrency ?? mainCurrency.data;
  const fallback = fallbackCode ? registry.find(fallbackCode) : null;
  const choices = currencyChoices(registry.all(), accountList, mainCurrency.data);
  const currencyOf = (accountId: AccountId | null): CurrencyInfo | null => {
    const chosen = accountList.find((account) => account.id === accountId);
    return (chosen ? lookup(chosen) : undefined) ?? (fallback?.ok ? fallback.value : null);
  };
  return {
    registry,
    marks,
    today,
    openedOn,
    accounts,
    mainCurrency,
    primaryAccount,
    budgets: budgets.data,
    /** Every Goal, archived ones included; undefined until loaded. */
    goals,
    /** What an editor that opens with a Goal from the address waits for. */
    goalQueriesFor: (goal: string | undefined) =>
      goal === undefined ? [] : [openGoals, archivedGoals],
    /** Every Loan, archived ones included, with what is left; undefined until loaded. */
    loans,
    accountList,
    lookup,
    optionalInfo,
    choices,
    currencyOf,
    /** The Tax queries the editor waits for, as it waits for the Books. */
    taxQueries: [taxRates, taxEnabled, filings, financed],
    /** The filings a convert waits for; a plain Transfer is in no return, so it waits for none. */
    filedFor: (convertFrom: Entry | undefined) => (convertFrom === undefined ? [] : [filings]),
    /** What the filed-return guard reads. */
    filed: {
      filings: filings.data ?? [],
      books: books.data ?? [],
      categories: categories.data ?? [],
      ...(financed.data && { financed: financed.data }),
    },
    contexts: (currency: CurrencyInfo | null, pickable: readonly Account[], help?: CategoryHelp) =>
      sectionContexts({
        optionalInfo,
        marks,
        settings,
        currency,
        mainCurrency: mainCurrency.data ?? null,
        choices,
        accounts: pickable,
        today: openedOn,
        budgets: budgets.data,
        goals,
        binnedGoals,
        loans,
        binnedLoanIds,
        categories: categories.data,
        help,
        taxRates: taxRates.data,
        taxEnabled: taxEnabled.data,
        books: books.data,
      }),
  };
}

/** The lookups of the Entry editor, which alone also reads the use of Categories. */
export function useEntryEditorLookups(storedCurrency: CurrencyCode | undefined) {
  const lookups = useEntryLookups(storedCurrency);
  const { ready, help } = useCategoryHelp(lookups.today);
  return {
    ...lookups,
    help,
    /** What an editor with a Category choice waits for; a failed read is no error. */
    helpQuery: { isError: false, isSuccess: ready },
    contexts: (currency: CurrencyInfo | null, pickable: readonly Account[]) =>
      lookups.contexts(currency, pickable, help),
  };
}
