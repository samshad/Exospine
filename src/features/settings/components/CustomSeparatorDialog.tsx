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
import { type CurrencyInfo, type FormattingSettings, validateCustomSeparators } from '@/domain';
import { useId, useState } from 'react';

import {
  formatCustomSeparatorPreview,
  separatorErrorMessage,
} from '../model/formatting-view-model';

export interface CustomSeparatorDialogProps {
  readonly open: boolean;
  readonly settings: FormattingSettings;
  readonly previewCurrency: CurrencyInfo;
  readonly saving: boolean;
  readonly onClose: () => void;
  readonly onSave: (thousands: string, decimal: string) => void;
}

/** Dialog for choosing custom single-character thousands and decimal separators. */
export function CustomSeparatorDialog({
  open,
  settings,
  previewCurrency,
  saving,
  onClose,
  onSave,
}: CustomSeparatorDialogProps) {
  const [thousands, setThousands] = useState(settings.thousandsSeparator);
  const [decimal, setDecimal] = useState(settings.decimalSeparator);
  const thousandsId = useId();
  const decimalId = useId();

  const validation = validateCustomSeparators(thousands, decimal);
  const errorText = validation.ok ? null : separatorErrorMessage(validation.error);
  const previewText = validation.ok
    ? formatCustomSeparatorPreview(settings, previewCurrency, thousands, decimal)
    : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Custom number format</DialogTitle>
          <DialogDescription>Choose single-character separators for amounts.</DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (validation.ok && !saving) {
              onSave(thousands, decimal);
            }
          }}
        >
          <div className="space-y-1.5">
            <label htmlFor={thousandsId} className="text-sm font-medium">
              Thousands separator
            </label>
            <Input
              id={thousandsId}
              value={thousands}
              onChange={(event) => {
                setThousands(event.target.value);
              }}
              placeholder="e.g. , or space (or leave empty)"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={decimalId} className="text-sm font-medium">
              Decimal separator
            </label>
            <Input
              id={decimalId}
              value={decimal}
              onChange={(event) => {
                setDecimal(event.target.value);
              }}
              placeholder="e.g. . or ,"
            />
          </div>

          {errorText !== null && (
            <p role="alert" className="text-sm break-words text-destructive">
              {errorText}
            </p>
          )}

          {previewText !== null && (
            <div className="rounded-md border bg-muted/40 px-3 py-2">
              <p className="text-xs text-muted-foreground">Preview</p>
              <p className="text-base font-semibold tabular-nums">{previewText}</p>
            </div>
          )}

          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!validation.ok || saving}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
