import { ManageSearchField } from '@/components/domain';
import { SegmentedControl } from '@/components/ui/segmented-control';

import { type LoanFilter as Filter } from '../model/loans-list';
import { BORROWED_TEXT, FILTER_LOANS_TEXT, LENT_TEXT, SEARCH_LOANS_TEXT } from '../model/loan-text';

const OPTIONS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'lent', label: LENT_TEXT },
  { value: 'borrowed', label: BORROWED_TEXT },
];

/** The Loans control bar: All | Lent | Borrowed and the search; they wrap, nothing hides. */
export function LoanFilter({
  filter,
  onFilter,
  search,
  onSearch,
}: {
  filter: Filter;
  onFilter: (filter: Filter) => void;
  search: string;
  onSearch: (search: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl
        label={FILTER_LOANS_TEXT}
        options={OPTIONS}
        value={filter}
        onChange={onFilter}
      />
      <div className="min-w-48 flex-1">
        <ManageSearchField label={SEARCH_LOANS_TEXT} search={search} onSearch={onSearch} />
      </div>
    </div>
  );
}
