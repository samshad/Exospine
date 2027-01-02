import type { Category, CategoryId } from '@/domain';
import { type ReactNode, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { startOnDialog } from '../ui/start-on-dialog';
import { categoriesFoundText } from './category-search-texts';
import { CategorySearchField } from './CategorySearchField';
import { searchedMergeOptions } from './merge-search';
import { useCategorySearch } from './use-category-search';

/** A longer list of Categories can be searched. */
const LONGEST_PLAIN_LIST = 12;
const NOTHING_HIDDEN: ReadonlySet<CategoryId> = new Set();

/** One row of the merge picker: what is picked, how it reads, and what trails it. */
export interface MergePickerOption<T> {
  readonly key: string;
  readonly value: T;
  readonly label: string;
  readonly detail?: string | null;
  readonly trailing?: ReactNode;
}

interface MergePickerDialogProps<T> {
  open: boolean;
  title: string;
  emptyText: string;
  options: readonly MergePickerOption<T>[];
  /** For options that are Categories: what a long list is searched in. Each `key` is an id. */
  searchIn?: readonly Category[];
  onSelect: (value: T) => void;
  onClose: () => void;
}

interface OptionListProps<T> {
  options: readonly MergePickerOption<T>[];
  onSelect: (value: T) => void;
}

function OptionList<T>({ options, onSelect }: OptionListProps<T>) {
  return (
    <ul className="flex flex-col gap-2">
      {options.map((option) => (
        <li key={option.key}>
          <button
            type="button"
            onClick={() => {
              onSelect(option.value);
            }}
            className="flex min-h-[44px] w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-left hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="min-w-0 break-words">
              <span className="font-medium">{option.label}</span>
              {option.detail != null && (
                <span className="ml-2 text-sm text-muted-foreground">{option.detail}</span>
              )}
            </span>
            {option.trailing}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The options under "Search categories"; the typed text goes when the dialog closes. */
function SearchedOptionList<T>({
  options,
  searchIn,
  onSelect,
}: OptionListProps<T> & { searchIn: readonly Category[] }) {
  const [text, setText] = useState('');
  const search = useCategorySearch(text, {
    categories: searchIn,
    kind: null,
    level: 'both',
    hidden: NOTHING_HIDDEN,
    notSureKind: null,
    hasNotSureRow: false,
  });
  const { shown, found } = searchedMergeOptions(options, text, search.matches, searchIn);

  return (
    <div className="min-w-0 space-y-2">
      <CategorySearchField
        text={text}
        onText={setText}
        status={found > 0 ? categoriesFoundText(found) : search.status}
      />
      {shown.length > 0 && <OptionList options={shown} onSelect={onSelect} />}
    </div>
  );
}

/** Lists what a merge can go into, or explains when nothing can. */
export function MergePickerDialog<T>({
  open,
  title,
  emptyText,
  options,
  searchIn,
  onSelect,
  onClose,
}: MergePickerDialogProps<T>) {
  if (!open) return null;

  const searched = searchIn !== undefined && options.length > LONGEST_PLAIN_LIST;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {/* With the field, a phone would open its keyboard over the list. */}
      <DialogContent showCloseButton={false} onOpenAutoFocus={searched ? startOnDialog : undefined}>
        <DialogHeader>
          <DialogTitle className="min-w-0 break-words">{title}</DialogTitle>
        </DialogHeader>
        {options.length === 0 ? (
          <p className="min-w-0 text-sm break-words text-muted-foreground">{emptyText}</p>
        ) : searched ? (
          <SearchedOptionList options={options} searchIn={searchIn} onSelect={onSelect} />
        ) : (
          <OptionList options={options} onSelect={onSelect} />
        )}
        <DialogFooter className="sm:flex-wrap">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] sm:min-h-0"
            onClick={onClose}
          >
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
