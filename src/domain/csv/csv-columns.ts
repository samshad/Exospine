import { ATTACHMENT_LIMITS } from '../attachments/attachment';
import { CATEGORY_EMOJI_MAX, CATEGORY_ICON_MAX } from '../categories/category';
import { NOTE_MAX, TITLE_MAX } from '../entries/entry';
import { EXCLUDED_BUDGETS_MAX } from '../entries/excluded-budgets-cap';

/** Exact 43 v1 CSV headers in 02 §5.5 order. */
export const CSV_V1_HEADERS = [
  'id',
  'account',
  'account_last4',
  'account_type',
  'amount',
  'currency',
  'title',
  'note',
  'date',
  'time',
  'kind',
  'direction',
  'status',
  'category name',
  'subcategory name',
  'category_kind',
  'color',
  'icon',
  'emoji',
  'book',
  'tax_label',
  'tax_rate',
  'tax_amount',
  'tax_manual',
  'pre_tax_amount',
  'equivalent_amount',
  'equivalent_currency',
  'pair_id',
  'loan_id',
  'goal_id',
  'budget_id',
  'excluded_budget_ids',
  'schedule_kind',
  'due_date',
  'repeat_every',
  'repeat_unit',
  'repeat_end',
  'next_created',
  'series_id',
  'series_date',
  'series_day',
  'attachments',
  'loan_interest_amount',
] as const;

/** The link columns import cannot keep as-is, in the order the "Dropped" note names them. */
export const CSV_LINK_COLUMNS = ['loan_id', 'goal_id', 'budget_id', 'excluded_budget_ids'] as const;

export type CsvV1Header = (typeof CSV_V1_HEADERS)[number];

/** 02 §5.5 limits. */
export const CSV_LIMITS = {
  maxFileBytes: 50 * 1024 * 1024,
  maxRows: 200_000,
  titleMax: TITLE_MAX,
  noteMax: NOTE_MAX,
  iconMax: CATEGORY_ICON_MAX,
  emojiMax: CATEGORY_EMOJI_MAX,
  excludedBudgetsMax: EXCLUDED_BUDGETS_MAX,
  repeatEveryMin: 1,
  repeatEveryMax: 1000,
  seriesDayMin: 1,
  seriesDayMax: 31,
  attachmentsMax: ATTACHMENT_LIMITS.perEntryMax,
} as const;
