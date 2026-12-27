import { BookSwitcher } from '@/components/domain/BookSwitcher';
import { useFormatting } from '@/components/domain/formatting-context';
import { SwitchRow } from '@/components/domain/entry-filter/SwitchRow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type Book, type BookScope, type TaxBookPick, taxBookScope } from '@/domain';
import { useRef } from 'react';

import { FILTERS_TEXT } from '../model/custom-report-texts';
import {
  CATEGORY_BREAKDOWN_TEXT,
  CLEAR_EXTRA_FILTERS_TEXT,
  extraFiltersText,
} from '../model/tax-report-texts';
import type { TaxReportCsv } from '../model/tax-report-data';
import { TaxDownloadMenu } from './TaxDownloadMenu';

interface TaxReportToolbarProps {
  csv: TaxReportCsv;
  books: readonly Book[];
  pick: TaxBookPick;
  onBook: (scope: BookScope) => void;
  categoriesOn: boolean;
  onCategories: (on: boolean) => void;
  filtersCount: number;
  onOpenFilters: () => void;
  onClearFilters: () => void;
}

/**
 * The report's Book and Category switches, its downloads and its Filters; a long Book name wraps,
 * and nothing scrolls sideways. The badge stays in sight, so a narrowed figure is not taken for the
 * return.
 */
export function TaxReportToolbar({
  csv,
  books,
  pick,
  onBook,
  categoriesOn,
  onCategories,
  filtersCount,
  onOpenFilters,
  onClearFilters,
}: TaxReportToolbarProps) {
  const { ready } = useFormatting();
  const filtersButton = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <BookSwitcher books={books} scope={taxBookScope(pick)} onChange={onBook} />
      <SwitchRow label={CATEGORY_BREAKDOWN_TEXT} checked={categoriesOn} onChange={onCategories} />
      <TaxDownloadMenu csv={csv} />
      <Button
        ref={filtersButton}
        type="button"
        variant="outline"
        disabled={!ready}
        onClick={onOpenFilters}
      >
        {FILTERS_TEXT}
      </Button>
      {filtersCount > 0 && (
        <>
          <Badge variant="secondary">{extraFiltersText(filtersCount)}</Badge>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              // This button goes with the filters, so focus moves before it does.
              filtersButton.current?.focus();
              onClearFilters();
            }}
          >
            {CLEAR_EXTRA_FILTERS_TEXT}
          </Button>
        </>
      )}
    </div>
  );
}
