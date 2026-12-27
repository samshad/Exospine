import { BookSwitcher } from '@/components/domain/BookSwitcher';
import { CsvButton } from '@/components/domain/CsvButton';
import { useFormatting } from '@/components/domain/formatting-context';
import { MonthStepper } from '@/components/domain/MonthStepper';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DOWNLOAD_CSV_TEXT } from '@/shared/lib/common-texts';

import type { MonthlyLedgerData } from '../model/ledger-data';
import { AMOUNT_BASIS_TEXT, amountBasisOptions, filtersLabel } from '../model/ledger-texts';

/** Month stepper, amount basis switch (Tax on), Book switch (all-Accounts ledger only), Filters and Download CSV; wraps on a narrow screen, never scrolls sideways. */
export function LedgerToolbar({
  data,
  onOpenFilters,
}: {
  data: MonthlyLedgerData;
  onOpenFilters: () => void;
}) {
  const { ready } = useFormatting();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <MonthStepper
        month={data.month}
        onPrevious={data.previousMonth}
        onNext={data.nextMonth}
        onPickMonth={data.pickMonth}
      />
      {data.taxOn && (
        <SegmentedControl
          label={AMOUNT_BASIS_TEXT}
          options={amountBasisOptions()}
          value={data.basis}
          onChange={data.pickBasis}
        />
      )}
      {data.account === null && (
        <BookSwitcher books={data.books} scope={data.scope} onChange={data.switchBook} />
      )}
      <Button type="button" variant="outline" disabled={!ready} onClick={onOpenFilters}>
        {filtersLabel(data.filtersCount)}
      </Button>
      <CsvButton
        label={DOWNLOAD_CSV_TEXT}
        busy={data.csv.busy}
        shut={data.csvShut}
        onDownload={data.csv.download}
      />
    </div>
  );
}
