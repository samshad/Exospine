import { Button } from '@/components/ui/button';
import { FilterChips } from '@/components/domain/entry-filter/FilterChips';

import { CLEAR_ALL_TEXT } from '../model/custom-report-texts';
import type { ReportChip, ReportGroup } from '../model/report-types';

interface ReportCriteriaChipsProps {
  chips: readonly ReportChip[];
  /** A tap on a chip: open the panel at its group. */
  onOpen: (group: ReportGroup) => void;
  onRemove: (chip: ReportChip) => void;
  onClearAll: () => void;
}

/**
 * The row above the results that says what the report shows (story 14). A tap on a chip opens its
 * group, × removes it (the period has none), "Clear all" ends the row.
 */
export function ReportCriteriaChips({
  chips,
  onOpen,
  onRemove,
  onClearAll,
}: ReportCriteriaChipsProps) {
  return (
    <FilterChips
      chips={chips}
      onOpen={(chip) => {
        onOpen(chip.group);
      }}
      onRemove={onRemove}
      canRemove={(chip) => chip.remove !== null}
    >
      {chips.some((chip) => chip.remove !== null) && (
        <li>
          <Button type="button" variant="ghost" size="sm" onClick={onClearAll}>
            {CLEAR_ALL_TEXT}
          </Button>
        </li>
      )}
    </FilterChips>
  );
}
