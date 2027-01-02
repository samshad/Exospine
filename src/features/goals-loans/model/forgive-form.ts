import {
  type Category,
  type CategoryHelp,
  type CategoryId,
  type CategoryKind,
  type Loan,
  loanCategoryKind,
  mainCategoryChoices,
} from '@/domain';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';

/** The Forgive remaining dialog (03 §2.5.10, stories 86, 87; non-spec texts 14 to 16, plan §10 item 6). */
export const FORGIVE_TITLE_TEXT = 'Forgive remaining';
export const FORGIVE_BODY_TEXT =
  'Records one no-account entry for what is left and settles this loan with no account balance change.';
export const COUNT_QUESTION_TEXT = 'Count the forgiven amount?';
export const DONT_COUNT_TEXT = "Don't count it";

export const forgiveHintText = (direction: Loan['direction'], amount: string): string =>
  direction === 'borrowed' ? `They let you off ${amount}.` : `You let them off ${amount}.`;
export const forgaveText = (amount: string): string => `Forgave ${amount}`;

export type ForgiveCounting = 'none' | 'count';

/** What the dialog holds: whether the forgiven amount is counted, and the counted Category. */
export interface ForgiveForm {
  readonly counting: ForgiveCounting;
  readonly categoryId: CategoryId | null;
}

export const newForgiveForm = (): ForgiveForm => ({ counting: 'none', categoryId: null });

export const countOptionLabel = (kind: CategoryKind): string =>
  kind === 'income' ? 'Count as income' : 'Count as expense';

export const noCategoryText = (kind: CategoryKind): string =>
  kind === 'income' ? 'Add an Income category first' : 'Add an Expense category first';

export interface ForgiveContext {
  readonly loan: Loan;
  /** What is left, as money text (`totalAmountText`). */
  readonly amountText: string;
  readonly settled: boolean;
  /** Those the form offers (`formCategories`). */
  readonly categories: readonly Category[];
}

export interface ForgiveView {
  readonly name: string;
  readonly settled: boolean;
  readonly hint: string;
  readonly amountText: string;
  readonly kind: CategoryKind;
  readonly countLabel: string;
  readonly counting: ForgiveCounting;
  readonly categoryId: CategoryId | null;
  /** Set when counting and the Loan's Category kind has none; Submit stays off. */
  readonly noCategory: string | null;
  readonly canSubmit: boolean;
}

/** What the dialog shows for a form, and whether it can be submitted. */
export function forgiveView(form: ForgiveForm, ctx: ForgiveContext): ForgiveView {
  const { loan } = ctx;
  const kind = loanCategoryKind(loan, 'forgiveness');
  const counting = form.counting === 'count';
  const choices = mainCategoryChoices(ctx.categories, kind, form.categoryId);
  const categoryId = choices.some((category) => category.id === form.categoryId)
    ? form.categoryId
    : null;
  const { amountText } = ctx;
  return {
    name: loan.name,
    settled: ctx.settled,
    hint: forgiveHintText(loan.direction, amountText),
    amountText,
    kind,
    countLabel: countOptionLabel(kind),
    counting: form.counting,
    categoryId,
    noCategory: counting && choices.length === 0 ? noCategoryText(kind) : null,
    canSubmit: !ctx.settled && (!counting || categoryId !== null),
  };
}

/** The Category the write counts: null unless counting. */
export const countedCategory = (form: ForgiveForm, view: ForgiveView): CategoryId | null =>
  form.counting === 'count' ? view.categoryId : null;

/** What the Forgive dialog's container hands its view. */
export interface ForgiveData extends KeptState {
  readonly status: LoadStatus;
  /** Never opens: the dialog has no Discard prompt. */
  readonly discard: EditorSessionControls['discard'];
  /** True when the Loan could not be shown (gone or unreadable). */
  readonly loadFailed: boolean;
  readonly form: ForgiveForm;
  readonly view: ForgiveView | null;
  /** All of them, as read, for the picker. */
  readonly categories: readonly Category[];
  readonly help: CategoryHelp;
  readonly saving: boolean;
  /** The save error box text, or null. */
  readonly error: string | null;
  readonly change: (patch: Partial<ForgiveForm>) => void;
  readonly submit: () => void;
  readonly cancel: () => void;
}
