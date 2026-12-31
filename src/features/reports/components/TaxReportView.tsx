import { HeldHeight } from '@/components/domain/HeldHeight';
import { FiltersPanel, LoadError, TooLargeNotice } from '@/components/domain';
import { type FilingSlot, taxBookScope } from '@/domain';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import { type ReactNode, useId } from 'react';

import type { TaxReportData } from '../model/tax-report-data';
import { TAX_REPORT_ERROR_TEXT, TAX_REPORT_TEXT } from '../model/report-texts';
import { statusLineOf } from '../model/tax-report-filings';
import { noPaidEntriesText, PICK_ANOTHER_PERIOD_TEXT } from '../model/tax-report-texts';
import { ReportEmpty } from './ReportEmpty';
import { TaxCurrencySection } from './TaxCurrencySection';
import { TaxedEntries } from './TaxedEntries';
import { TaxPeriodPicker } from './TaxPeriodPicker';
import { TaxReportToolbar } from './TaxReportToolbar';

/**
 * The Tax Report page. Nothing but the header draws until the address holds a period; a failed read
 * keeps the tiles.
 */
export function TaxReportView({
  data,
  filingSection,
}: {
  data: TaxReportData;
  filingSection?: ((slot: FilingSlot) => ReactNode) | undefined;
}) {
  const headingId = useId();
  const panelFocus = useReturnFocus();
  const { period, status } = data;
  const emptyName = period?.emptyName ?? null;
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
      <header>
        <h2 id={headingId} className="text-xl font-semibold">
          {TAX_REPORT_TEXT}
        </h2>
      </header>
      {period !== null && (
        <TaxPeriodPicker
          data={period}
          statusLines={data.pick !== 'home'}
          onPeriod={data.onPeriod}
          onYear={data.onYear}
        />
      )}
      {/* Stays mounted while its text changes, so each change is read out once. */}
      {period !== null && (
        <p role="status" className="sr-only">
          {statusLineOf(period.chosen, period.status)}
        </p>
      )}
      {period !== null && data.pick !== null && (
        <>
          <TaxReportToolbar
            books={data.books}
            pick={data.pick}
            onBook={data.onBook}
            categoriesOn={data.categoriesOn}
            onCategories={data.onCategories}
            filtersCount={data.filtersCount}
            onOpenFilters={() => {
              panelFocus.remember();
              data.panel.onOpenChange(true);
            }}
            onClearFilters={data.onClearFilters}
            csv={data.csv}
          />
          <FiltersPanel {...data.panel} hideKinds onCloseAutoFocus={panelFocus.onCloseAutoFocus} />
        </>
      )}
      <HeldHeight loading={status === 'loading'} className="flex min-w-0 flex-col gap-4">
        {status === 'error' && <LoadError message={TAX_REPORT_ERROR_TEXT} onRetry={data.retry} />}
        {data.tooLargeFilter !== null && data.pick !== null && (
          <TooLargeNotice scope={taxBookScope(data.pick)} filter={data.tooLargeFilter} />
        )}
        {data.blocks.map((block) => (
          <TaxCurrencySection
            key={block.currency}
            block={block}
            shape={data.shape}
            showsBadge={data.blocks.length > 1}
            wide={data.wide}
            books={data.books}
            categories={data.categories}
            categoriesOn={data.categoriesOn}
          />
        ))}
        {emptyName !== null && (
          <ReportEmpty title={noPaidEntriesText(emptyName)} lines={[PICK_ANOTHER_PERIOD_TEXT]} />
        )}
        {/* Under no other condition, so an open dialog stays while the report loads. */}
        {data.filingSlot !== null && filingSection?.(data.filingSlot)}
        {data.taxed !== null && <TaxedEntries data={data.taxed} />}
      </HeldHeight>
    </section>
  );
}
