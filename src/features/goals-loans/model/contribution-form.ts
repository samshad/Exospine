import {
  type Account,
  type AccountId,
  type Book,
  type Category,
  type CategoryHelp,
  type CategoryId,
  type CivilDate,
  type ContributionPlan,
  type ContributionProblem,
  type CurrencyInfo,
  type Entry,
  type EntryId,
  evaluateAmountExpression,
  finishScheduledSave,
  mainCategoryChoices,
  type MinorUnits,
  newEntryBook,
  newStandardEntry,
  newTransfer,
  type NumberMarks,
  openAccountsIn,
  planContribution,
  type RepeatUnit,
  type Result,
  scheduleFields,
  SERIES_PERIOD_CAP,
  TITLE_MAX,
  transferTargets,
  type UtcMillis,
} from '@/domain';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';

export type ContributionMode = 'transfer' | 'income';
export type ContributionWork = 'amount' | 'split';
export type RepeatChoice = 'weekly' | 'every-2-weeks' | 'monthly' | 'yearly';

/** What the dialog holds; `fromId` is From in a Transfer and the Account in Income. */
export interface ContributionForm {
  readonly mode: ContributionMode;
  readonly fromId: AccountId | null;
  readonly toId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly repeat: RepeatChoice;
  readonly work: ContributionWork;
  readonly amountText: string;
  readonly countText: string;
  readonly firstOn: CivilDate;
}

const REPEATS: Readonly<Record<RepeatChoice, { every: number; unit: RepeatUnit }>> = {
  weekly: { every: 1, unit: 'weekly' },
  'every-2-weeks': { every: 2, unit: 'weekly' },
  monthly: { every: 1, unit: 'monthly' },
  yearly: { every: 1, unit: 'yearly' },
};

/** A fresh dialog: a Transfer, monthly, by amount, starting on `today`. */
export const newContributionForm = (today: CivilDate): ContributionForm => ({
  mode: 'transfer',
  fromId: null,
  toId: null,
  categoryId: null,
  repeat: 'monthly',
  work: 'amount',
  amountText: '',
  countText: '',
  firstOn: today,
});

/** The count field keeps digits only, no leading zero, and never more than the series cap. */
export function countFieldText(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  return digits !== '' && Number(digits) > SERIES_PERIOD_CAP ? String(SERIES_PERIOD_CAP) : digits;
}

export interface ContributionContext {
  readonly currency: Account['currency'];
  readonly accounts: readonly Account[];
  /** Those the form offers (`formCategories`). */
  readonly categories: readonly Category[];
  readonly info: CurrencyInfo;
  readonly marks: NumberMarks;
  /** What is left to save. */
  readonly remaining: MinorUnits;
}

/** What the form shows and whether Save is on, worked out from the form and what is loaded. */
export interface ContributionView {
  readonly offered: readonly Account[];
  readonly from: Account | null;
  readonly targets: readonly Account[];
  readonly to: Account | null;
  /** False when there is no main Income Category to offer. */
  readonly hasIncomeCategory: boolean;
  readonly categoryId: CategoryId | null;
  readonly plan: Result<ContributionPlan, ContributionProblem>;
  readonly canSave: boolean;
}

/** Open Accounts in the Goal's currency; From is the chosen one, else the only one, else the default. */
export function contributionView(
  form: ContributionForm,
  ctx: ContributionContext,
): ContributionView {
  const offered = openAccountsIn(ctx.currency, ctx.accounts, null);
  const from =
    offered.find((account) => account.id === form.fromId) ??
    (offered.length === 1 ? offered[0] : offered.find((account) => account.isDefault)) ??
    null;
  const targets = from === null ? [] : transferTargets(from, ctx.accounts);
  const to = targets.find((account) => account.id === form.toId) ?? null;
  const incomeCategories = mainCategoryChoices(ctx.categories, 'income', form.categoryId);
  const categoryId = incomeCategories.some((category) => category.id === form.categoryId)
    ? form.categoryId
    : null;
  const base = { remaining: ctx.remaining, ...REPEATS[form.repeat], firstOn: form.firstOn };
  const parsed = evaluateAmountExpression(form.amountText, ctx.info, ctx.marks);
  const plan =
    form.work === 'amount'
      ? planContribution({
          ...base,
          mode: 'amount',
          amount: parsed.ok ? parsed.value.amount : (0 as MinorUnits),
        })
      : planContribution({ ...base, mode: 'split', count: Number(form.countText) });
  const placed =
    form.mode === 'transfer' ? from !== null && to !== null : from !== null && categoryId !== null;
  return {
    offered,
    from,
    targets,
    to,
    hasIncomeCategory: incomeCategories.length > 0,
    categoryId,
    plan,
    canSave: plan.ok && placed,
  };
}

/** What the Recurring contribution container hands its dialog. */
export interface ContributionData extends KeptState {
  /** A contribution for this Goal is not surely settled, from this dialog or an earlier one: Save is off. */
  readonly held: boolean;
  readonly status: LoadStatus;
  readonly info: CurrencyInfo;
  readonly today: CivilDate;
  readonly form: ContributionForm;
  /** Null until everything it is worked out from has loaded. */
  readonly view: ContributionView | null;
  /** All of them, as read, for the picker. */
  readonly categories: readonly Category[];
  readonly help: CategoryHelp;
  /** "<goal name> · <amount> left", once Saved has loaded. */
  readonly note: string | null;
  readonly reached: boolean;
  readonly saving: boolean;
  readonly cancel: () => void;
  readonly discard: EditorSessionControls['discard'];
  readonly change: (patch: Partial<ContributionForm>) => void;
  readonly save: () => void;
}

export interface ContributionIds {
  readonly ids: readonly EntryId[];
  readonly group: string;
  readonly fallbackId: () => string;
}

/** The Repeating Entry (or both Transfer halves) to write, and the next occurrence when the first is already due. */
export function contributionRows(
  form: ContributionForm,
  view: ContributionView,
  ctx: {
    readonly goalName: string;
    readonly books: readonly Book[];
    readonly today: CivilDate;
    readonly now: UtcMillis;
  } & ContributionIds,
): { rows: Entry[]; next: Entry[] } | null {
  const { from, to, plan } = view;
  const [id, pairId] = ctx.ids;
  if (!plan.ok || from === null || id === undefined) return null;
  const { every, unit } = REPEATS[form.repeat];
  const fields = scheduleFields(
    { choice: 'repeating', every, unit, endOn: plan.value.endOn },
    { date: form.firstOn, stored: null, move: null },
  );
  const title = ctx.goalName.slice(0, TITLE_MAX);
  let made: readonly Entry[];
  if (form.mode === 'transfer') {
    if (to === null || pairId === undefined) return null;
    const transfer = newTransfer({
      id,
      pairId,
      group: ctx.group,
      from,
      to,
      amount: { amount: plan.value.amount, currency: from.currency },
      occurredOn: form.firstOn,
      timeOfDay: null,
      title,
      note: '',
      books: ctx.books,
      viewedBook: undefined,
      now: ctx.now,
    });
    if (!transfer.ok) return null;
    made = transfer.value;
  } else {
    if (view.categoryId === null) return null;
    made = [
      newStandardEntry({
        id,
        account: from,
        categoryId: view.categoryId,
        direction: 'inflow',
        amount: plan.value.amount,
        occurredOn: form.firstOn,
        title,
        note: '',
        bookId: newEntryBook(from, ctx.books, undefined),
        now: ctx.now,
      }),
    ];
  }
  const { rows, next } = finishScheduledSave(
    made.map((entry) => ({ ...entry, ...fields })),
    {
      isNew: true,
      today: ctx.today,
      fallbackId: ctx.fallbackId,
      now: ctx.now,
      // A contribution is always a new Entry, so nothing is stored.
      storedWasDoneSchedule: false,
    },
  );
  return { rows, next };
}
