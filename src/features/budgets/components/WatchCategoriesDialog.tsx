import { searchedMains, useSearchText } from '@/components/domain';
import { categoriesFoundText } from '@/components/domain/category-search-texts';
import { CategorySearchField } from '@/components/domain/CategorySearchField';
import { ChoiceList } from '@/components/domain/entry-filter/ChoiceList';
import { useCategorySearch } from '@/components/domain/use-category-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { startOnDialog } from '@/components/ui/start-on-dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Category, CategoryId } from '@/domain';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import {
  WATCH_CLEAR_TEXT,
  WATCH_CLOSE_TEXT,
  WATCH_DONE_TEXT,
  WATCH_TITLE,
} from '../model/watch-categories';

const NONE_HIDDEN: ReadonlySet<CategoryId> = new Set();

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: readonly Category[];
  searchList: readonly Category[];
  watched: readonly CategoryId[];
  onSave: (ids: readonly CategoryId[]) => void;
}

/** The panel: choices are held here, saved on Done and dropped on close (story 105). */
function WatchPanel({
  options,
  searchList,
  watched,
  onSave,
  onClose,
}: Omit<DialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [draft, setDraft] = useState<readonly CategoryId[]>(watched);
  const { text, setText, keep, stays } = useSearchText(draft);
  const search = useCategorySearch(text, {
    categories: searchList,
    kind: null,
    level: 'main',
    hidden: NONE_HIDDEN,
    notSureKind: null,
    hasNotSureRow: false,
    archived: true,
  });
  const { shown, found } = searchedMains(options, search.matches, stays);
  const rows = text.trim() === '' ? options : shown;
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={WATCH_CLOSE_TEXT}
            className="absolute top-3 right-3"
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{WATCH_CLOSE_TEXT}</TooltipContent>
      </Tooltip>
      <div className="mr-10 min-w-0 space-y-2">
        <CategorySearchField
          text={text}
          onText={setText}
          status={found > 0 ? categoriesFoundText(found) : search.status}
        />
      </div>
      <div className="max-h-64 min-h-0 overflow-y-auto">
        {rows.length > 0 && (
          <ChoiceList
            legend={WATCH_TITLE}
            options={rows.map((category) => ({ value: category.id, label: category.name }))}
            selected={draft}
            onToggle={(id) => {
              keep(id);
              setDraft((current) =>
                current.includes(id) ? current.filter((c) => c !== id) : [...current, id],
              );
            }}
          />
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDraft([]);
          }}
        >
          {WATCH_CLEAR_TEXT}
        </Button>
        <Button
          type="button"
          onClick={() => {
            onSave(draft);
            onClose();
          }}
        >
          {WATCH_DONE_TEXT}
        </Button>
      </div>
    </>
  );
}

/** Pick the Categories to watch: a dialog from 928 px, a bottom sheet below (03 `:1137`). */
export function WatchCategoriesDialog({ open, onOpenChange, ...rest }: DialogProps) {
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const close = () => {
    onOpenChange(false);
  };
  const panel = open ? <WatchPanel {...rest} onClose={close} /> : null;
  return wide ? (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={startOnDialog}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{WATCH_TITLE}</DialogTitle>
        </DialogHeader>
        {panel}
      </DialogContent>
    </Dialog>
  ) : (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={startOnDialog}
        className="max-h-[85dvh] gap-4 p-4"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{WATCH_TITLE}</SheetTitle>
        </SheetHeader>
        {panel}
      </SheetContent>
    </Sheet>
  );
}
