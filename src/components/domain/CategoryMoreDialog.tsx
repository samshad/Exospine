import type { Category, CategoryId } from '@/domain';
import { SEARCH_CATEGORIES_TEXT } from '@/shared/lib/field-texts';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { startOnDialog } from '../ui/start-on-dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

interface CategoryMoreDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: readonly Category[];
  value: CategoryId | null;
  onPick: (id: CategoryId) => void;
}

/** The full, searchable Category list behind the `More` chip. */
export function CategoryMoreDialog({
  open,
  onOpenChange,
  categories,
  value,
  onPick,
}: CategoryMoreDialogProps) {
  const [text, setText] = useState('');
  const needle = text.trim().toLowerCase();
  const shown = categories.filter((category) => category.name.toLowerCase().includes(needle));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setText('');
        onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={startOnDialog}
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
              className="absolute top-3 right-3"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              <XIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close category picker</TooltipContent>
        </Tooltip>
        <Input
          type="search"
          className="mr-10 w-auto"
          aria-label={SEARCH_CATEGORIES_TEXT}
          placeholder={SEARCH_CATEGORIES_TEXT}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <ul className="max-h-64 overflow-y-auto rounded-md border">
          {shown.map((category) => (
            <li key={category.id}>
              <button
                type="button"
                aria-pressed={category.id === value}
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent aria-pressed:bg-accent aria-pressed:font-semibold"
                onClick={() => {
                  onPick(category.id);
                }}
              >
                {category.name}
              </button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="text-sm text-muted-foreground">No categories found</p>}
      </DialogContent>
    </Dialog>
  );
}
