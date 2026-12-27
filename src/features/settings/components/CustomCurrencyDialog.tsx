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
import { validateCustomCurrency } from '@/domain';
import { type SyntheticEvent, useId, useState } from 'react';

import { type CustomCurrencyItem, LOCKED_IN_USE_TEXT } from './CustomCurrenciesSection';

export interface CustomCurrencyDraft {
  readonly id?: string | undefined;
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly exponent: number;
}

export interface CustomCurrencyDialogProps {
  readonly open: boolean;
  readonly editing: CustomCurrencyItem | null;
  readonly existingCurrencies: readonly CustomCurrencyItem[];
  readonly inUse: boolean;
  readonly saving: boolean;
  /** The last save is kept and not saved yet: Save is off, so it is not sent twice. */
  readonly kept: boolean;
  readonly unsavedCount: number;
  /** Why the last save did not end well: a text to show, or a validation code of the save. */
  readonly saveError: string | null;
  readonly onClose: () => void;
  readonly onSave: (draft: CustomCurrencyDraft) => void;
}

type ValidationError = Extract<ReturnType<typeof validateCustomCurrency>, { ok: false }>['error'];

function currencyErrorMessage(error: ValidationError): string {
  switch (error) {
    case 'invalid-currency-code':
    case 'unknown-currency':
      return 'Code must be 2–10 letters or digits.';
    case 'duplicate-code':
      return 'That currency code already exists.';
    case 'invalid-exponent':
      return 'Decimal places must be between 0 and 8.';
  }
}

/** The save checks the code again against the list it reads, and throws the bare code. */
function saveErrorMessage(error: string): string {
  switch (error) {
    case 'invalid-currency-code':
    case 'unknown-currency':
    case 'duplicate-code':
    case 'invalid-exponent':
      return currencyErrorMessage(error);
    default:
      return error;
  }
}

function CurrencyDialogFooter({
  saving,
  canSave,
  onClose,
}: {
  readonly saving: boolean;
  readonly canSave: boolean;
  readonly onClose: () => void;
}) {
  return (
    <DialogFooter className="flex-col gap-2 sm:flex-row">
      <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" disabled={!canSave || saving}>
        Save
      </Button>
    </DialogFooter>
  );
}

/** Modal dialog for adding or editing a Custom Currency. */
export function CustomCurrencyDialog({
  open,
  editing,
  existingCurrencies,
  inUse,
  saving,
  kept,
  unsavedCount,
  saveError,
  onClose,
  onSave,
}: CustomCurrencyDialogProps) {
  const [code, setCode] = useState(editing?.code ?? '');
  const [name, setName] = useState(editing?.name ?? '');
  const [symbol, setSymbol] = useState(editing?.symbol ?? '');
  const [exponentText, setExponentText] = useState(
    editing !== null ? String(editing.exponent) : '2',
  );

  const codeId = useId();
  const nameId = useId();
  const symbolId = useId();
  const exponentId = useId();

  const others =
    editing === null ? existingCurrencies : existingCurrencies.filter((c) => c.id !== editing.id);
  // Locked fields show what is stored, also when something else was typed before the lock.
  const stored = inUse ? existingCurrencies.find((c) => c.id === editing?.id) : undefined;
  const shownCode = stored?.code ?? code;
  const shownExponent = stored === undefined ? exponentText : String(stored.exponent);
  // Off while kept too: the dialog closes by itself, and what was typed meanwhile would be lost.
  const fieldsOff = saving || kept;
  const trimmedExp = shownExponent.trim();
  const parsedExponent = /^\d+$/.test(trimmedExp) ? Number(trimmedExp) : Number.NaN;
  const validation = validateCustomCurrency(
    { code: shownCode, name, symbol, exponent: parsedExponent },
    others,
  );

  const showError =
    !validation.ok &&
    (validation.error === 'invalid-exponent'
      ? shownExponent !== '2' || editing !== null
      : shownCode !== '' || editing !== null);
  const errorText = showError ? currencyErrorMessage(validation.error) : null;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !saving) onClose();
  };

  const handleSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!validation.ok || saving || kept) return;
    onSave({
      ...(editing !== null ? { id: editing.id } : {}),
      code: validation.value.code,
      name: validation.value.name,
      symbol: validation.value.symbol,
      exponent: validation.value.exponent,
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>
            {editing === null ? 'Add custom currency' : 'Edit custom currency'}
          </DialogTitle>
          <DialogDescription>
            Define a currency code, display name, optional symbol, and decimal places.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label htmlFor={codeId} className="text-sm font-medium">
              Code
            </label>
            <Input
              id={codeId}
              value={shownCode}
              disabled={inUse || fieldsOff}
              onChange={(event) => {
                setCode(event.target.value);
              }}
              placeholder="e.g. XYZ"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={nameId} className="text-sm font-medium">
              Name
            </label>
            <Input
              id={nameId}
              value={name}
              disabled={fieldsOff}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder="e.g. Gold Ounce"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={symbolId} className="text-sm font-medium">
              Symbol
            </label>
            <Input
              id={symbolId}
              value={symbol}
              disabled={fieldsOff}
              onChange={(event) => {
                setSymbol(event.target.value);
              }}
              placeholder="e.g. ¤ (optional)"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={exponentId} className="text-sm font-medium">
              Decimal places
            </label>
            <Input
              id={exponentId}
              type="number"
              min={0}
              max={8}
              step={1}
              value={shownExponent}
              disabled={inUse || fieldsOff}
              onChange={(event) => {
                setExponentText(event.target.value);
              }}
            />
          </div>

          {inUse && <p className="text-xs text-muted-foreground">{LOCKED_IN_USE_TEXT}</p>}

          {errorText !== null && (
            <p role="alert" className="text-sm break-words text-destructive">
              {errorText}
            </p>
          )}

          {saveError !== null && (
            <p role="alert" className="text-sm break-words text-destructive">
              {saveErrorMessage(saveError)}
            </p>
          )}

          <KeptLine kept={kept} unsavedCount={unsavedCount} />

          <CurrencyDialogFooter
            saving={saving}
            canSave={validation.ok && !kept}
            onClose={onClose}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
