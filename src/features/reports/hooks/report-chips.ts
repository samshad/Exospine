import {
  categoriesChipLabel,
  MAXIMUM_TEXT,
  MINIMUM_TEXT,
  notUsedText,
  readableBound,
  searchChipLabel,
  SIDE_OPTIONS,
  unreadBoundLabel,
  withoutReadBounds,
} from '@/components/domain/entry-filter/filter-chips';
import {
  BUSINESS_BOOK_TEXT,
  formatCount,
  formatTaxRate,
  HOME_BOOK_TEXT,
  type NumberMarks,
  parseTaxRate,
  type ReportFilter,
  reportPeriodLabel,
} from '@/domain';
import { DELETED_BOOK_TEXT, NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';

import {
  amountRangeText,
  DELETED_ACCOUNT_TEXT,
  DELETED_CATEGORY_TEXT,
  overText,
  TAX_WITH_TEXT,
  taxRateChipText,
  TAX_WITHOUT_TEXT,
  underText,
} from '../model/custom-report-texts';
import type { ReportChip, ReportChipNames, ReportGroup } from '../model/report-types';
import { TAX_RATE_TEXT } from '../model/report-view-texts';

/** "<first> +N" for several picks (story 14); N in the person's marks. */
function firstPlus(labels: readonly string[], marks: NumberMarks): string {
  const [first = ''] = labels;
  return labels.length > 1 ? `${first} +${formatCount(labels.length - 1, marks)}` : first;
}

function amountChipLabel(f: ReportFilter, marks: NumberMarks): string | null {
  const min = readableBound(f.minAmount, marks);
  const max = readableBound(f.maxAmount, marks);
  if (min !== '' && max !== '') return amountRangeText(min, max);
  if (min !== '') return overText(min);
  return max !== '' ? underText(max) : null;
}

/** The chip for the Tax choice; none for "Any" or for a rate that does not read (it gets its own chip). */
function taxChipLabel(f: ReportFilter, marks: NumberMarks): string | null {
  if (f.tax.kind === 'with') return TAX_WITH_TEXT;
  if (f.tax.kind === 'without') return TAX_WITHOUT_TEXT;
  if (f.tax.kind !== 'rate') return null;
  const rate = parseTaxRate(f.tax.rateText, marks);
  return rate.ok ? taxRateChipText(formatTaxRate(rate.value, marks)) : null;
}

/** The chip for a Specific rate the match ignores because it does not read; none for a blank one. */
function unreadRateLabel({ tax }: ReportFilter, marks: NumberMarks): string | null {
  if (tax.kind !== 'rate' || tax.rateText.trim() === '') return null;
  return parseTaxRate(tax.rateText, marks).ok ? null : notUsedText(TAX_RATE_TEXT, tax.rateText);
}

/**
 * The criteria chips in panel order (rule 16). `f` is already through `withTaxSetting`, so Tax off
 * gives no Tax chip. A remove function takes the report's stored filter back with only its
 * criterion cleared.
 */
export function reportChips(
  f: ReportFilter,
  names: ReportChipNames,
  marks: NumberMarks,
): ReportChip[] {
  const chips: ReportChip[] = [];
  const add = (
    key: string,
    group: ReportGroup,
    label: string | null,
    remove: (g: ReportFilter) => ReportFilter,
  ) => {
    if (label !== null && label !== '') chips.push({ key, group, label, remove });
  };
  chips.push({
    key: 'period',
    group: 'timeline',
    label: reportPeriodLabel(f.period),
    remove: null,
  });
  const bookLabel = (pick: string): string =>
    pick === 'home'
      ? HOME_BOOK_TEXT
      : pick === 'business'
        ? BUSINESS_BOOK_TEXT
        : (names.books.get(pick) ?? DELETED_BOOK_TEXT);
  add('books', 'accounts-and-books', firstPlus(f.books.map(bookLabel), marks), (g) => ({
    ...g,
    books: [],
  }));
  add(
    'accounts',
    'accounts-and-books',
    firstPlus(
      f.accountIds.map((id) => names.accounts.get(id) ?? DELETED_ACCOUNT_TEXT),
      marks,
    ),
    (g) => ({ ...g, accountIds: [] }),
  );
  const side = SIDE_OPTIONS.find((option) => option.value === f.side);
  add('side', 'what', f.side === 'all' ? null : (side?.label ?? null), (g) => ({
    ...g,
    side: 'all',
  }));
  const picked = [...f.categoryIds, ...f.subcategoryIds];
  add(
    'categories',
    'what',
    picked.length === 0
      ? null
      : categoriesChipLabel(
          firstPlus(
            picked.map((id) => names.categories.get(id) ?? DELETED_CATEGORY_TEXT),
            marks,
          ),
          f.notTheseCategories,
        ),
    (g) => ({ ...g, categoryIds: [], subcategoryIds: [], notTheseCategories: false }),
  );
  add('no-subcategory', 'what', f.noSubcategory ? NO_SUBCATEGORY_TEXT : null, (g) => ({
    ...g,
    noSubcategory: false,
  }));
  const anyTax = (g: ReportFilter): ReportFilter => ({ ...g, tax: { kind: 'any' } });
  add('tax', 'what', taxChipLabel(f, marks), anyTax);
  add('rate-unread', 'what', unreadRateLabel(f, marks), anyTax);
  add('currencies', 'what', firstPlus(f.currencies, marks), (g) => ({ ...g, currencies: [] }));
  add(
    'search',
    'search-and-amount',
    f.search.trim() === '' ? null : searchChipLabel(f.search),
    (g) => ({
      ...g,
      search: '',
    }),
  );
  add('amount', 'search-and-amount', amountChipLabel(f, marks), (g) => withoutReadBounds(g, marks));
  const minUnread = unreadBoundLabel(MINIMUM_TEXT, f.minAmount, marks);
  add('min-unread', 'search-and-amount', minUnread, (g) => ({ ...g, minAmount: '' }));
  const maxUnread = unreadBoundLabel(MAXIMUM_TEXT, f.maxAmount, marks);
  add('max-unread', 'search-and-amount', maxUnread, (g) => ({ ...g, maxAmount: '' }));
  return chips;
}
