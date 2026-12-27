import { BookSwitcher } from '@/components/domain/BookSwitcher';
import { MonthStepper } from '@/components/domain/MonthStepper';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { LOOK_BACKS } from '@/domain';
import { CURRENCY_TEXT } from '@/shared/lib/common-texts';

import type { CategoryReportData } from '../model/category-view';
import {
  KIND_OPTIONS,
  KIND_SWITCH_LABEL,
  LOOK_BACK_SWITCH_LABEL,
  lookBackOptions,
  vsCaption,
} from '../model/category-texts';

/** Month stepper with its caption, kind and look-back switches and the Book switch; wraps, never scrolls sideways. */
export function CategoryToolbar({ data }: { data: CategoryReportData }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <MonthStepper
          month={data.month}
          onPrevious={data.previousMonth}
          onNext={data.nextMonth}
          onPickMonth={data.pickMonth}
        />
        <span className="text-sm text-muted-foreground">{vsCaption(data.lookBack)}</span>
      </div>
      <SegmentedControl
        label={KIND_SWITCH_LABEL}
        options={KIND_OPTIONS}
        value={data.kind}
        onChange={data.onKind}
      />
      <SegmentedControl
        label={LOOK_BACK_SWITCH_LABEL}
        options={lookBackOptions()}
        value={String(data.lookBack)}
        onChange={(value) => {
          const picked = LOOK_BACKS.find((n) => String(n) === value);
          if (picked !== undefined) data.onLookBack(picked);
        }}
      />
      <BookSwitcher books={data.books} scope={data.scope} onChange={data.switchBook} />
      {data.currency !== null && data.currencies.length > 1 && (
        <SegmentedControl
          label={CURRENCY_TEXT}
          options={data.currencies.map((code) => ({ value: code, label: code }))}
          value={data.currency}
          onChange={data.onCurrency}
        />
      )}
    </div>
  );
}
