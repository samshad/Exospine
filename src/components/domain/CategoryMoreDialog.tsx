import type { Category, CategoryId } from '@/domain';
import type { CategoryMatch } from '@/domain/categories/ready-made/search';
import { cn } from 'cn';
import { XIcon } from 'lucide-react';

import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { startOnDialog } from '../ui/start-on-dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { notSureRowText } from './category-search-texts';
import { CategoryMatchRow, CategorySearch } from './CategorySearch';
import type { CategorySearchOptions } from './use-category-search';

interface CategoryMoreDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  search: CategorySearchOptions;
  /** The main Categories on offer. */
  pickable: readonly Category[];
  value: CategoryId | null;
  onPick: (match: CategoryMatch) => void;
  /** A plain press on one of `pickable`, without a search. */
  onPress: (category: Category) => void;
  onCloseAutoFocus: (event: Event) => void;
}

const LIST = 'max-h-64 overflow-y-auto p-1';

/** The full, searchable Category list behind the `More` chip. */
export function CategoryMoreDialog({
  open,
  onOpenChange,
  search,
  pickable,
  value,
  onPick,
  onPress,
  onCloseAutoFocus,
}: CategoryMoreDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="px-[min(1.5rem,max(5vw,20vw_-_2.5rem))]"
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={startOnDialog}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {/* No visible title in docs/srs 03; the name reuses the field label. */}
        <DialogHeader className="sr-only">
          <DialogTitle>Category</DialogTitle>
        </DialogHeader>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close category picker"
              className="absolute top-3 right-[min(0.75rem,max(3vw,20vw_-_2.5rem))]"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              <XIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close category picker</TooltipContent>
        </Tooltip>
        {/* The field leaves room for the close button. */}
        <div className="min-w-0 [&_input]:w-[calc(100%-min(2.5rem,22vw))] [&_input]:px-[min(0.75rem,max(3vw,20vw_-_2.5rem))]">
          <CategorySearch
            {...search}
            value={value}
            onPick={onPick}
            listClassName={LIST}
            whenEmpty={(notSure) =>
              (pickable.length > 0 || notSure) && (
                <ul className={cn('rounded-md border', LIST)}>
                  {pickable.map((category) => (
                    <CategoryMatchRow
                      key={category.id}
                      match={{ category, parent: null }}
                      value={value}
                      onPick={() => {
                        onPress(category);
                      }}
                    />
                  ))}
                  {notSure && (
                    <CategoryMatchRow
                      key="not-sure"
                      match={notSure}
                      value={value}
                      onPick={onPick}
                      label={notSureRowText(notSure)}
                    />
                  )}
                </ul>
              )
            }
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
