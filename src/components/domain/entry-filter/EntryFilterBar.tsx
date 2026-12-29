import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  ENTRY_SORTS,
  isFilterActive,
  oneOf,
  resetFilter,
  type EntryFilter,
  type EntrySort,
} from '@/domain';
import { ArrowUpDownIcon, SearchIcon, XIcon } from 'lucide-react';
import { CLEAR_SEARCH_TEXT } from '@/shared/lib/common-texts';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import { useState, type ReactNode } from 'react';

import { useFormatting } from '../formatting-context';
import { DateRangeDialog } from './DateRangeDialog';
import { dateRangeLabel, filterChips, SIDE_OPTIONS, type FilterNames } from './filter-chips';
import { FilterChips } from './FilterChips';
import { ToolbarSlot } from './ToolbarSlot';

const SORT_LABELS: Record<EntrySort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  largest: 'Largest amount',
  smallest: 'Smallest amount',
  title: 'Title A\u2013Z',
};

const SEARCH_PLACEHOLDER = 'Search by name, note, account, or category\u2026';

interface EntryFilterBarProps {
  filter: EntryFilter;
  /** How many Filters-panel kinds are set; the container counts only ids that still exist. */
  moreFiltersCount: number;
  /** Names for the chips. */
  names: FilterNames;
  onChange: (filter: EntryFilter) => void;
  onOpenFilters: () => void;
  /** Takes the toolbar rows' place, at the same height, while set (the selection bar). Chips stay below. */
  replacement?: ReactNode;
  /** Optional actions rendered in the toolbar actions row between Sort and Reset. */
  extraActions?: ReactNode;
}

/** The Entries toolbar and its chip row. It holds no filter state: every change goes up through `onChange`. */
export function EntryFilterBar({
  filter,
  moreFiltersCount,
  names,
  onChange,
  onOpenFilters,
  replacement = null,
  extraActions = null,
}: EntryFilterBarProps) {
  const [dateOpen, setDateOpen] = useState(false);
  const dateFocus = useReturnFocus();
  const openDates = () => {
    dateFocus.remember();
    setDateOpen(true);
  };
  // Until the number format is read, a typed amount cannot be read: the panel stays shut.
  const { marks, ready } = useFormatting();
  const chips = filterChips(filter, names, marks);
  const range = dateRangeLabel(filter.from, filter.to);

  return (
    <div className="grid gap-3">
      <ToolbarSlot replacement={replacement}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="text"
              aria-label={SEARCH_PLACEHOLDER}
              placeholder={SEARCH_PLACEHOLDER}
              value={filter.search}
              onChange={(event) => {
                onChange({ ...filter, search: event.target.value });
              }}
              className="px-9"
            />
            {filter.search !== '' && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={CLEAR_SEARCH_TEXT}
                onClick={() => {
                  onChange({ ...filter, search: '' });
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2"
              >
                <XIcon aria-hidden="true" />
              </Button>
            )}
          </div>
          <Button type="button" variant="outline" onClick={openDates}>
            {range ?? 'Date range'}
          </Button>
          <Button type="button" variant="outline" disabled={!ready} onClick={onOpenFilters}>
            {moreFiltersCount > 0 ? `More filters (${String(moreFiltersCount)})` : 'More filters'}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="Show"
            options={SIDE_OPTIONS}
            value={filter.side}
            onChange={(side) => {
              onChange({ ...filter, side });
            }}
          />
          <DropdownMenu>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Sort: ${SORT_LABELS[filter.sort]}`}
                    >
                      <ArrowUpDownIcon aria-hidden="true" />
                      Sort
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>{`Sort: ${SORT_LABELS[filter.sort]}`}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={filter.sort}
                onValueChange={(value) => {
                  const sort = oneOf(ENTRY_SORTS, value);
                  if (sort !== null) onChange({ ...filter, sort });
                }}
              >
                {ENTRY_SORTS.map((sort) => (
                  <DropdownMenuRadioItem key={sort} value={sort}>
                    {SORT_LABELS[sort]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {extraActions}
          {isFilterActive(filter, marks) && (
            <Button
              type="button"
              variant="link"
              onClick={() => {
                onChange(resetFilter(filter));
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </ToolbarSlot>
      <FilterChips
        chips={chips}
        onOpen={(chip) => {
          if (chip.key === 'dates') openDates();
          else onOpenFilters();
        }}
        canOpen={(chip) => ready || chip.key === 'dates'}
        onRemove={(chip) => {
          onChange(chip.remove(filter));
        }}
      />
      <DateRangeDialog
        open={dateOpen}
        from={filter.from}
        to={filter.to}
        onOpenChange={setDateOpen}
        onCloseAutoFocus={dateFocus.onCloseAutoFocus}
        onApply={(from, to) => {
          onChange({ ...filter, from, to });
        }}
      />
    </div>
  );
}
