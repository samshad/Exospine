import { AccountsSection } from '@/components/domain/entry-filter/AccountsSection';
import { CategoriesSection } from '@/components/domain/entry-filter/CategoriesSection';
import { ChoiceList, PanelSection } from '@/components/domain/entry-filter/ChoiceList';
import { SIDE_OPTIONS } from '@/components/domain/entry-filter/filter-chips';
import { AmountSection } from '@/components/domain/entry-filter/PanelSections';
import { PresetPeriodPicker } from '@/components/domain/period/PresetPeriodPicker';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { CurrencyCode, EntrySide } from '@/domain';
import { CURRENCY_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';

import type { CustomReportData } from '../model/custom-report-data';
import type { ReportGroup } from '../model/report-types';
import {
  ACCOUNTS_AND_BOOKS_TEXT,
  AMOUNT_TITLE_TEXT,
  BOOKS_TEXT,
  SEARCH_AND_AMOUNT_TEXT,
  SEARCH_LABEL_TEXT,
  SEARCH_PLACEHOLDER_TEXT,
  TIMELINE_TEXT,
  TYPE_TEXT,
  WHAT_TEXT,
} from '../model/custom-report-texts';
import {
  type BookChoice,
  bookOptions,
  currencyOptions,
  tickedBooks,
  withBookToggled,
} from '../model/report-panel';
import { ReportTaxGroup } from './ReportTaxGroup';

/** One named group: screen readers hear its title with the controls inside (the Timeline picker too). */
function Group({
  title,
  group,
  data,
  children,
}: {
  title: string;
  group: ReportGroup;
  data: CustomReportData;
  children: ReactNode;
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { focusGroup, onFocused } = data;
  // A chip tap asks for this group: put focus on its title, then say it was done.
  useEffect(() => {
    if (focusGroup !== group) return;
    heading.current?.focus();
    onFocused();
  }, [focusGroup, group, onFocused]);
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-3">
      <h3 ref={heading} id={titleId} tabIndex={-1} className="text-base font-semibold outline-none">
        {title}
      </h3>
      {children}
    </div>
  );
}

/** The four groups of the Report Filters panel, in order (rule 15). Every change applies at once. */
export function ReportFilterGroups({ data }: { data: CustomReportData }) {
  const { filter, panel } = data;
  const { onFilter } = panel;
  const searchId = useId();
  const books = bookOptions(panel.books);
  return (
    <div className="grid gap-6">
      <Group title={TIMELINE_TEXT} group="timeline" data={data}>
        <PresetPeriodPicker
          value={filter.period}
          onChange={data.onPeriod}
          ctx={data.periodCtx}
          onCycleStartDay={data.onCycleStartDay}
        />
      </Group>
      <Group title={ACCOUNTS_AND_BOOKS_TEXT} group="accounts-and-books" data={data}>
        <AccountsSection draft={filter} onDraft={onFilter} accounts={panel.accounts} closedGroup />
        {books.length > 0 && (
          <PanelSection title={BOOKS_TEXT}>
            <ChoiceList<BookChoice>
              legend={BOOKS_TEXT}
              options={books}
              selected={tickedBooks(filter.books, panel.books)}
              onToggle={(choice) => {
                onFilter({ ...filter, books: withBookToggled(filter.books, panel.books, choice) });
              }}
            />
          </PanelSection>
        )}
      </Group>
      <Group title={WHAT_TEXT} group="what" data={data}>
        <PanelSection title={TYPE_TEXT}>
          <SegmentedControl<EntrySide>
            label={TYPE_TEXT}
            options={SIDE_OPTIONS}
            value={filter.side}
            onChange={(side) => {
              onFilter({ ...filter, side });
            }}
          />
        </PanelSection>
        <CategoriesSection
          draft={filter}
          onDraft={onFilter}
          categories={panel.categories}
          help={panel.help}
          archivedGroup
        />
        {panel.taxOn && <ReportTaxGroup filter={filter} onFilter={onFilter} marks={panel.marks} />}
        {panel.currencies.length > 0 || filter.currencies.length > 0 ? (
          <PanelSection title={CURRENCY_TEXT}>
            <ChoiceList<CurrencyCode>
              legend={CURRENCY_TEXT}
              options={currencyOptions(panel.currencies, filter, panel.accounts)}
              selected={filter.currencies}
              onToggle={(code) => {
                onFilter({ ...filter, currencies: toggled(filter.currencies, code) });
              }}
            />
          </PanelSection>
        ) : null}
      </Group>
      <Group title={SEARCH_AND_AMOUNT_TEXT} group="search-and-amount" data={data}>
        <div className="grid content-start gap-1.5">
          <label htmlFor={searchId} className="text-sm">
            {SEARCH_LABEL_TEXT}
          </label>
          <Input
            id={searchId}
            placeholder={SEARCH_PLACEHOLDER_TEXT}
            value={filter.search}
            onChange={(event) => {
              onFilter({ ...filter, search: event.target.value });
            }}
          />
        </div>
        <AmountSection
          draft={filter}
          onDraft={onFilter}
          marks={panel.marks}
          title={AMOUNT_TITLE_TEXT}
        />
      </Group>
    </div>
  );
}
