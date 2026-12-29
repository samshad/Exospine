import { DIRECTION_LABELS } from '@/components/domain/entry-filter/filter-chips';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { asksUnsignedAs, type BankColumnMap, type Direction, type ParsedCsvTable } from '@/domain';

const LABEL = 'Amounts without a minus sign are';
const OPTIONS = [
  { value: 'inflow', label: DIRECTION_LABELS.inflow },
  { value: 'outflow', label: DIRECTION_LABELS.outflow },
] as const;

interface UnsignedAmountsChoiceProps {
  readonly bankMap: BankColumnMap;
  readonly table: ParsedCsvTable | null;
  readonly onUpdateBankMap: (patch: Partial<BankColumnMap>) => void;
}

/** Which way the money goes when the file does not say it. Nothing when the file does. */
export function UnsignedAmountsChoice({
  bankMap,
  table,
  onUpdateBankMap,
}: UnsignedAmountsChoiceProps) {
  if (!asksUnsignedAs(bankMap, table)) return null;
  return (
    <div className="flex flex-col gap-1.5 sm:grid sm:grid-cols-[13rem_1fr] sm:items-center sm:gap-4">
      <span className="text-sm font-medium">{LABEL}</span>
      <SegmentedControl<Direction | ''>
        label={LABEL}
        options={OPTIONS}
        value={bankMap.unsignedAs ?? ''}
        onChange={(next) => {
          if (next !== '') onUpdateBankMap({ unsignedAs: next });
        }}
      />
    </div>
  );
}
