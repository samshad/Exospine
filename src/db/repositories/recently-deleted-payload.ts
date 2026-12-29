import {
  ACCOUNT_TYPES,
  type Account,
  type Book,
  BOOK_KINDS,
  CATEGORY_KINDS,
  type Category,
  type ItemPayload,
  MATCH_MODES,
  oneOf,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCurrencyCode,
  parseSavedTitleId,
  type SavedTitle,
  utcMillis,
} from '@/domain';

import {
  budgetPayloadFromJson,
  budgetPayloadToJson,
  limitsFromJson,
  limitsToJson,
} from './recently-deleted-budget-payload';
import { goalPayloadFromJson, goalPayloadToJson } from './recently-deleted-goal-payload';
import { loanPayloadFromJson, loanPayloadToJson } from './recently-deleted-loan-payload';
import { isCount, isFlag, isRecord, isText, type Json, nullable } from '@/shared/lib/json-guards';
import { allOf } from './json-guards';
import { entriesOf, snapshotOf } from './recently-deleted-entry-rows';
import { savedReportOf } from './recently-deleted-saved-report';
import { taxFilingOf } from './recently-deleted-tax-filing';
import { taxRateOf } from './recently-deleted-tax-rate';

// jscpd:ignore-start -- L5 per-table snapshot readers
function accountOf(raw: unknown): Account | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseAccountId(raw.id) : null;
  const currency = isText(raw.currency) ? parseCurrencyCode(raw.currency) : null;
  const book = isText(raw.defaultBookId) ? parseBookId(raw.defaultBookId) : null;
  const type = oneOf(ACCOUNT_TYPES, raw.type);
  if (!id?.ok || !currency?.ok || type === null || !isText(raw.name)) return null;
  if (raw.defaultBookId !== null && !book?.ok) return null;
  if (!nullable(isText)(raw.last4) || !nullable(isCount)(raw.colour)) return null;
  if (!isCount(raw.sortOrder) || !isFlag(raw.isDefault) || !isFlag(raw.isClosed)) return null;
  return {
    id: id.value,
    name: raw.name,
    type,
    last4: raw.last4,
    currency: currency.value,
    defaultBookId: book?.ok ? book.value : null,
    colour: raw.colour,
    sortOrder: raw.sortOrder,
    isDefault: raw.isDefault,
    isClosed: raw.isClosed,
  };
}

function bookOf(raw: unknown): Book | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseBookId(raw.id) : null;
  const kind = oneOf(BOOK_KINDS, raw.kind);
  if (!id?.ok || kind === null || !isText(raw.name)) return null;
  if (!nullable(isCount)(raw.colour) || !nullable(isText)(raw.icon)) return null;
  if (!isCount(raw.sortOrder) || !isFlag(raw.isDefault) || !isFlag(raw.isArchived)) return null;
  return {
    id: id.value,
    name: raw.name,
    kind,
    colour: raw.colour,
    icon: raw.icon,
    sortOrder: raw.sortOrder,
    isDefault: raw.isDefault,
    isArchived: raw.isArchived,
  };
}

function categoryOf(raw: unknown): Category | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseCategoryId(raw.id) : null;
  const parent = isText(raw.parentId) ? parseCategoryId(raw.parentId) : null;
  const kind = oneOf(CATEGORY_KINDS, raw.kind);
  if (!id?.ok || kind === null || !isText(raw.name)) return null;
  if (raw.parentId !== null && !parent?.ok) return null;
  if (!nullable(isCount)(raw.colour) || !isCount(raw.sortOrder) || !isFlag(raw.isArchived)) {
    return null;
  }
  if (!nullable(isText)(raw.icon) || !nullable(isText)(raw.emoji)) return null;
  return {
    id: id.value,
    name: raw.name,
    kind,
    parentId: parent?.ok ? parent.value : null,
    colour: raw.colour,
    icon: raw.icon,
    emoji: raw.emoji,
    sortOrder: raw.sortOrder,
    isArchived: raw.isArchived,
  };
}

function savedTitleOf(raw: unknown): SavedTitle | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseSavedTitleId(raw.id) : null;
  const category = isText(raw.categoryId) ? parseCategoryId(raw.categoryId) : null;
  const sub = isText(raw.subcategoryId) ? parseCategoryId(raw.subcategoryId) : null;
  const matchMode = oneOf(MATCH_MODES, raw.matchMode);
  if (!id?.ok || !category?.ok || matchMode === null || !isText(raw.pattern)) return null;
  if (raw.subcategoryId !== null && !sub?.ok) return null;
  if (!isCount(raw.sortOrder) || !isCount(raw.createdAt)) return null;
  return {
    id: id.value,
    pattern: raw.pattern,
    matchMode,
    categoryId: category.value,
    subcategoryId: sub?.ok ? sub.value : null,
    sortOrder: raw.sortOrder,
    createdAt: utcMillis(raw.createdAt),
    // jscpd:ignore-end
  };
}

/** The text kept in `rows_json`: Entry rows as stored `entries` rows, other types as the payload. */
export function payloadToJson(payload: ItemPayload): string {
  switch (payload.type) {
    case 'entry':
      return JSON.stringify({ type: 'entry', rows: [snapshotOf(payload.entry)] });
    case 'transfer':
      return JSON.stringify({ type: 'transfer', rows: payload.halves.map(snapshotOf) });
    case 'budget':
      return budgetPayloadToJson(payload);
    case 'goal':
      return goalPayloadToJson(payload, payload.entries.map(snapshotOf));
    case 'loan':
      return loanPayloadToJson(payload, payload.entries.map(snapshotOf));
    case 'category':
      return JSON.stringify({ ...payload, limits: limitsToJson(payload.limits) });
    // No `default`: a new type does not compile until it says how it is written.
    case 'account':
    case 'book':
    case 'tax-rate':
    case 'saved-report':
    case 'tax-filing':
      return JSON.stringify(payload);
  }
}

/** The payload kept in `rows_json`; null when the text is unreadable or any field is wrong. */
export function payloadFromJson(text: string): ItemPayload | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || !isText(value.type) || !Object.hasOwn(DECODERS, value.type)) return null;
  return DECODERS[value.type as ItemPayload['type']](value);
}

/** One reader per type: a new `ItemPayload` type without one does not compile. */
const DECODERS = {
  entry: (value) => {
    const [entry] = entriesOf(value.rows) ?? [];
    return entry === undefined ? null : { type: 'entry', entry };
  },
  transfer: (value) => {
    const [first, second] = entriesOf(value.rows) ?? [];
    if (first === undefined) return null;
    return { type: 'transfer', halves: second === undefined ? [first] : [first, second] };
  },
  account: (value) => {
    const account = accountOf(value.account);
    return account === null ? null : { type: 'account', account };
  },
  book: (value) => {
    const book = bookOf(value.book);
    return book === null ? null : { type: 'book', book };
  },
  'tax-rate': (value) => {
    const taxRate = taxRateOf(value.taxRate);
    return taxRate === null ? null : { type: 'tax-rate', taxRate };
  },
  'saved-report': (value) => {
    const report = savedReportOf(value.report);
    return report === null ? null : { type: 'saved-report', report };
  },
  'tax-filing': (value) => {
    const filing = taxFilingOf(value.filing);
    return filing === null ? null : { type: 'tax-filing', filing };
  },
  budget: budgetPayloadFromJson,
  goal: (value) => goalPayloadFromJson(value, entriesOf(value.rows)),
  loan: (value) => loanPayloadFromJson(value, entriesOf(value.rows)),
  category: (value) => {
    const category = categoryOf(value.category);
    const subcategories = allOf(value.subcategories, categoryOf);
    const savedTitles = allOf(value.savedTitles, savedTitleOf);
    // A bin item saved before limits existed carried none.
    const limits = value.limits === undefined ? [] : limitsFromJson(value.limits);
    if (category === null || subcategories === null || savedTitles === null) return null;
    if (limits === null) return null;
    return { type: 'category', category, subcategories, savedTitles, limits };
  },
} satisfies Readonly<Record<ItemPayload['type'], (value: Json) => ItemPayload | null>>;
