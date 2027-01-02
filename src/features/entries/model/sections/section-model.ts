import type {
  Account,
  Attachment,
  BookId,
  BookKind,
  Budget,
  Category,
  CategoryHelp,
  CategoryKind,
  CivilDate,
  CurrencyCode,
  CurrencyInfo,
  Direction,
  Entry,
  EntryId,
  Goal,
  Loan,
  FormattingSettings,
  NumberMarks,
  TaxRateRecord,
  TotalAmount,
  Upload,
} from '@/domain';

import type { EntryForm } from '../entry-form';
import type { TransferForm } from '../transfer-form';

/** The ids of the registered sections, A to Z. */
export const SECTION_IDS = [
  'attachments',
  'budget',
  'equivalent',
  'goal',
  'loan',
  'note',
  'resolution',
  'schedule',
  'tax',
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/** Where a section sits in the editor frame, top to bottom. */
export type SectionSlot = 'context' | 'afterAmount' | 'details' | 'moreOptions' | 'beforeFooter';

/** The form rows each slot may hold (03 §2.3.2); a section's row must be in its slot's list. */
export const SLOT_ROWS: Readonly<Record<SectionSlot, readonly number[]>> = {
  context: [2],
  afterAmount: [3],
  details: [11, 12, 13, 14],
  moreOptions: [15],
  beforeFooter: [16],
};

/** The forms a section shows on. */
export type SectionForms = 'entry' | 'transfer' | 'both';

/** The core form a section reads, tagged by which form it is. */
export type SectionCore =
  { form: 'entry'; core: EntryForm } | { form: 'transfer'; core: TransferForm };

/** What a section needs to start; may miss a currency code, unlike `SectionContext`. */
export interface SectionStartContext {
  currencyByCode: (code: CurrencyCode) => CurrencyInfo | undefined;
  marks?: NumberMarks;
  /** The day the editor opened on (frozen, so an open form never changes at midnight). */
  today: CivilDate;
  /** True when the section starts from an unsaved Duplicate copy, not from a stored Entry. */
  isCopy: boolean;
}

/** A Loan as the Loan section reads it: the Loan and what is left on it. */
export interface SectionLoan {
  readonly loan: Loan;
  readonly remaining: TotalAmount;
  /** The Start date: the first Principal row's date; null when it has none. */
  readonly startDate: CivilDate | null;
}

/** The kinds of a loan row. */
export type LoanRowKind = 'loan-principal' | 'loan-payment' | 'loan-forgiveness';

/** Attachment uploads to link and stored Attachment ids to remove on Save. */
export interface AttachmentChanges {
  readonly add: readonly string[];
  readonly remove: readonly string[];
}

/** What the Attachments section reads from the editor's lookups and upload store. */
export interface SectionAttachmentsContext {
  readonly stored?: readonly Attachment[];
  readonly entryUploads: readonly Upload[];
  readonly shown: boolean;
  readonly target: { readonly entryId: EntryId; readonly transferGroup: string | null } | null;
  readonly entryIds: readonly EntryId[];
}

/** What a section needs once the editor's lookups are known. */
export interface SectionContext {
  currency: CurrencyInfo;
  mainCurrency: CurrencyCode | null;
  currencyChoices: readonly CurrencyInfo[];
  currencyByCode: (code: CurrencyCode) => CurrencyInfo;
  accounts: readonly Account[];
  marks: NumberMarks;
  /** The person's number and money settings (a Loan cap text shows the currency with them). */
  settings: FormattingSettings;
  /** The day the editor opened on. */
  today: CivilDate;
  /** Every Budget, archived ones included; absent until they have loaded. */
  budgets?: readonly Budget[];
  /** Every Goal, archived ones included; absent until they have loaded. */
  goals?: readonly Goal[];
  /** The Goals in Recently Deleted by id (their links stand); absent until the bin has loaded. */
  binnedGoals?: ReadonlyMap<string, Pick<Goal, 'currency'>>;
  /** Every Loan (archived ones included) with what is left; absent until they have loaded. */
  loans?: readonly SectionLoan[];
  /** The ids of the Loans in Recently Deleted (their links stand); absent until the bin has loaded. */
  binnedLoanIds?: ReadonlySet<string>;
  /**
   * The loan kind the form saves as (the Loan section's link), else null; the editor sets it from
   * that slice so the Goal, Budget and Resolution sections can step aside on a loan row.
   */
  loanKind?: LoanRowKind | null;
  /** The form waits or repeats (a Schedule choice other than none); a Loan link needs a posted Entry. */
  scheduled?: boolean;
  /** Every Category, archived ones included; absent until they have loaded. */
  categories?: readonly Category[];
  /** What a Category choice knows of this person's use. */
  help?: CategoryHelp;
  /** The Kind of an Entry's Category (null when it has none); absent until the Categories have loaded. */
  categoryKind?: (entry: Pick<Entry, 'categoryId'>) => CategoryKind | null;
  /** Every Tax Rate, archived ones included; absent until they have loaded. */
  taxRates?: readonly TaxRateRecord[];
  /** Whether the Tax switch is on; absent until it has loaded. */
  taxEnabled?: boolean;
  /** The kind of a Book (null when unknown); absent until the Books have loaded. */
  bookKind?: (bookId: BookId) => BookKind | null;
  /** The Attachments state for this Entry or Transfer; absent until wired. */
  attachments?: SectionAttachmentsContext;
}

/** A section's field errors, keyed by field. */
export type SectionErrors = Readonly<Record<string, string>>;

/** One answer to a section's question: an answer to write, or back to the editor. */
export type SectionChoice<A> =
  { kind: 'answer'; label: string; answer: A } | { kind: 'back'; label: string };

/** A question a section asks at Save time. */
export interface SectionQuestion<A> {
  title: string;
  text: string;
  choices:
    | readonly [SectionChoice<A>, SectionChoice<A>]
    | readonly [SectionChoice<A>, SectionChoice<A>, SectionChoice<A>];
  /** The index of the choice that changes least; it takes the initial focus (a `back` choice when there is one). */
  safe: 0 | 1 | 2;
}

/** Each section's slice, by section id. */
export type SectionSlices = Readonly<Record<string, unknown>>;

/** Each section's answer, by section id. */
export type SectionAnswers = Readonly<Record<string, unknown>>;

/**
 * One section of the Entry editor, as pure rules. Methods are declared as method signatures
 * (bivariant) so a section fits the registry without a cast.
 */
export interface SectionModel<
  Slice,
  Field extends keyof Entry,
  Answer,
  Claim extends keyof Entry = never,
  Write = never,
> {
  readonly id: SectionId;
  readonly forms: SectionForms;
  readonly slot: SectionSlot;
  readonly row: number;
  readonly place: number;
  readonly fields: readonly Field[];
  /**
   * Core fields the section owns and writes in `patch` (the Loan section: kind and Category).
   * They join the edit's write list with `fields`, merged by `uniqueFields`.
   */
  readonly claims?: readonly Claim[];
  /** CSS selector of the control that takes focus when this section has the first error. */
  readonly focusTarget: string;
  /** Per error key, the selector of that error's own control, for a section with more than one. */
  readonly errorTargets?: Readonly<Record<string, string>>;
  start(stored: Entry | null, ctx: SectionStartContext): Slice;
  /** What the slice tells the other sections through their context. */
  contextFacts?(slice: Slice): Pick<SectionContext, 'loanKind' | 'scheduled'>;
  dirty(slice: Slice, initial: Slice): boolean;
  validate(slice: Slice, core: SectionCore, ctx: SectionContext): SectionErrors;
  /** Given its valid slice: the fields to write. */
  patch(
    slice: Slice,
    core: SectionCore,
    answer: Answer | null,
    ctx: SectionContext,
  ): Pick<Entry, Field | Claim>;
  /**
   * Data requests handed to `useSaveEntry` (a Loan's waiting Installments follow the Entry), built
   * from the Entry as it will be saved and the stored one (null on a new Entry). Written in the
   * same transaction, after the patch; a refused request saves nothing. Entry form only.
   */
  writes?(slice: Slice, built: Entry, stored: Entry | null, ctx: SectionContext): readonly Write[];
  /** Attachment uploads to link and stored Attachments to remove with the Entry or Transfer save. */
  attachments?(slice: Slice): AttachmentChanges | null;
  react?(slice: Slice, before: SectionCore, after: SectionCore, ctx: SectionContext): Slice;
  /** The slice after Save & add another; none means `start(null, …)`. */
  next?(slice: Slice): Slice;
  question?(slice: Slice, core: SectionCore, stored: Entry | null): SectionQuestion<Answer> | null;
  /** One line shown under More options (moreOptions sections only). */
  summary?(slice: Slice, ctx: SectionContext): string | null;
  /** Whether the section renders at all; absent means visible. */
  visible?(ctx: SectionContext): boolean;
  /** A note the editor shows under its banner while the slice holds something to tell. */
  notice?(slice: Slice, ctx: SectionContext): string | null;
  /** The full text of the row 2 chip ("Budget: <name>", "Contributing to: <goal>") while the slice holds a link. */
  chip?(slice: Slice, ctx: SectionContext, direction: Direction | null): string | null;
}

/** A section with its types erased, as the registry and the runner hold it. */
export type AnySectionModel = Omit<SectionModel<unknown, keyof Entry, unknown>, 'patch'> & {
  patch(slice: unknown, core: SectionCore, answer: unknown, ctx: SectionContext): Partial<Entry>;
};
