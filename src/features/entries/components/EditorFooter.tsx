import { DeleteAction } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';

import type { TaxConvert } from '../model/tax-convert';
import { DuplicateAction } from './DuplicateAction';
import { TaxConvertAction } from './TaxConvertAction';

/**
 * Duplicate on the left; Cancel ("Close" when read-only), "Copy to account…" (when given),
 * "Save & add another" (when offered) and Save on the right. Both editors share it.
 */
export function EditorFooter({
  readOnly,
  ready,
  saving,
  saveOff = false,
  cancelDisabled,
  showAddAnother,
  duplicate,
  onDelete,
  cancel,
  saveAndAddAnother,
  returnFocus,
  copy,
  taxConvert = null,
}: {
  /** Nothing to change (a Closed Account's Entry): the footer only closes. */
  readOnly: boolean;
  ready: boolean;
  saving: boolean;
  /** Only Save and Save & add another are off. */
  saveOff?: boolean;
  cancelDisabled: boolean;
  showAddAnother: boolean;
  duplicate: { dirty: boolean; duplicate: () => void } | null;
  onDelete: (() => void) | null;
  cancel: () => void;
  saveAndAddAnother: () => void;
  returnFocus: () => void;
  copy?: { currency: string; noTarget: boolean; onCopy: () => void };
  /** "Make it a tax payment", when the saved Entry offers it. */
  taxConvert?: TaxConvert['button'];
}) {
  const blocked = saving || !ready;
  return (
    <>
      {copy?.noTarget === true && (
        <p id="entry-copy-hint" className="text-sm text-muted-foreground">
          No open {copy.currency} account to copy to.
        </p>
      )}
      <DialogFooter className="sm:flex-wrap">
        <div className="flex flex-col gap-2 sm:mr-auto sm:flex-row">
          <div className="flex gap-2">
            {duplicate !== null && (
              <DuplicateAction
                dirty={duplicate.dirty}
                saving={saving}
                duplicate={duplicate.duplicate}
                returnFocus={returnFocus}
              />
            )}
            {onDelete !== null && <DeleteAction disabled={blocked} onDelete={onDelete} />}
          </div>
          {taxConvert !== null && (
            <TaxConvertAction {...taxConvert} saving={blocked} returnFocus={returnFocus} />
          )}
        </div>
        <Button type="button" variant="outline" disabled={cancelDisabled} onClick={cancel}>
          {readOnly ? 'Close' : 'Cancel'}
        </Button>
        {copy && (
          <Button
            type="button"
            variant="outline"
            disabled={saving || copy.noTarget}
            aria-describedby={copy.noTarget ? 'entry-copy-hint' : undefined}
            onClick={copy.onCopy}
          >
            Copy to account…
          </Button>
        )}
        {showAddAnother && (
          <Button
            type="button"
            variant="outline"
            disabled={blocked || saveOff}
            onClick={saveAndAddAnother}
          >
            Save & add another
          </Button>
        )}
        {!readOnly && (
          <Button type="submit" disabled={blocked || saveOff}>
            Save
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
