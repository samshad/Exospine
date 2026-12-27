import { KeptLine } from '@/components/domain/KeptLine';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { CurrencyCode, LimitMode } from '@/domain';
import type { KeptState } from '@/shared/lib/kept-state';
import { useState } from 'react';

import {
  LIMIT_DIALOG_TITLE,
  LIMIT_HELPER_TEXT,
  LIMIT_HINT,
  LIMIT_PERCENT_LABEL,
  limitAmountLabel,
  REMOVE_LIMIT_TEXT,
} from '../model/category-limits-text';
import { DETAIL_LOAD_FAILED_TEXT } from '../model/budget-detail-text';
import type { LimitEditing } from '../model/category-limits-data';

interface LimitDialogProps {
  editing: LimitEditing;
  mode: LimitMode;
  currencyCode: CurrencyCode;
  saving: boolean;
  held: boolean;
  heldLine: KeptState;
  readFailed: boolean;
  check: (text: string) => string | null;
  onSave: (text: string) => void;
  onRemove: () => void;
  onCancel: () => void;
}

/** "Category limit": the Category's name, one field, Remove limit (only when one exists), Cancel and Save. A bottom sheet on a narrow screen. */
export function LimitDialog({
  editing,
  mode,
  currencyCode,
  saving,
  held,
  heldLine,
  readFailed,
  check,
  onSave,
  onRemove,
  onCancel,
}: LimitDialogProps) {
  // The number typed means nothing in another mode or currency: then the field starts again.
  const basis = `${mode} ${currencyCode}`;
  const [typed, setTyped] = useState({ basis, text: editing.draft });
  if (typed.basis !== basis) setTyped({ basis, text: editing.draft });
  const { text } = typed;
  const error = check(text);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="top-auto bottom-0 max-w-full translate-y-0 rounded-b-none sm:top-[50%] sm:bottom-auto sm:max-w-lg sm:translate-y-[-50%] sm:rounded-lg"
        aria-describedby="limit-helper"
      >
        <DialogHeader>
          <DialogTitle>{LIMIT_DIALOG_TITLE}</DialogTitle>
          <DialogDescription>{editing.category.name}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving && !held && error === null) onSave(text);
          }}
        >
          <div className="space-y-1.5">
            <label htmlFor="limit-input" className="text-sm font-medium">
              {mode === 'fixed' ? limitAmountLabel(currencyCode) : LIMIT_PERCENT_LABEL}
            </label>
            <Input
              id="limit-input"
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              placeholder={LIMIT_HINT}
              value={text}
              aria-invalid={error === null ? undefined : true}
              aria-describedby={error === null ? 'limit-helper' : 'limit-helper limit-error'}
              onChange={(event) => {
                setTyped({ basis, text: event.target.value });
              }}
            />
            <p id="limit-helper" className="text-xs text-muted-foreground">
              {LIMIT_HELPER_TEXT}
            </p>
            {error !== null && (
              <p id="limit-error" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <KeptLine {...heldLine} />
          <div role="status" className="text-sm text-destructive empty:hidden">
            {readFailed && DETAIL_LOAD_FAILED_TEXT}
          </div>
          <DialogFooter className="sm:flex-wrap">
            {editing.limit !== undefined && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive sm:mr-auto"
                disabled={saving || held}
                onClick={onRemove}
              >
                {REMOVE_LIMIT_TEXT}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || held || error !== null}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
