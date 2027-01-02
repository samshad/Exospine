import { NO_CATEGORIES_FOUND_TEXT } from '@/components/domain/category-search-texts';
import { ChoiceList } from '@/components/domain/entry-filter/ChoiceList';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { startOnDialog } from '@/components/ui/start-on-dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Category, CategoryId } from '@/domain';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import {
  searchOptions,
  WATCH_CLEAR_TEXT,
  WATCH_CLOSE_TEXT,
  WATCH_DONE_TEXT,
  WATCH_SEARCH_LABEL,
  WATCH_TITLE,
} from '../model/watch-categories';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: readonly Category[];
  watched: readonly CategoryId[];
  onSave: (ids: readonly CategoryId[]) => void;
}

/** The panel: choices are held here, saved on Done and dropped on close (story 105). */
function WatchPanel({
  options,
  watched,
  onSave,
  onClose,
}: Omit<DialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [draft, setDraft] = useState<readonly CategoryId[]>(watched);
  const [text, setText] = useState('');
  const shown = searchOptions(options, text);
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
      <Input
        type="search"
        className="mr-10 w-auto"
        aria-label={WATCH_SEARCH_LABEL}
        placeholder={WATCH_SEARCH_LABEL}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <div className="max-h-64 min-h-0 overflow-y-auto">
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">{NO_CATEGORIES_FOUND_TEXT}</p>
        ) : (
          <ChoiceList
            legend={WATCH_TITLE}
            options={shown.map((category) => ({ value: category.id, label: category.name }))}
            selected={draft}
            onToggle={(id) => {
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
