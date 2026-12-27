import { SelectField } from '@/components/domain';
import { SelectItem } from '@/components/ui/select';

import type { RetentionPickerState } from '../model/retention-picker';
import {
  retentionConfirmBody,
  retentionConfirmLabel,
  retentionConfirmTitle,
  retentionLabel,
  retentionOptions,
} from '../model/retention-texts';
import { ConfirmDialog } from './ConfirmDialogs';

/** The "Keep for" select, plus the "Keep items for [N] days?" confirm for a shortening that deletes. */
export function RetentionPicker({ picker }: { picker: RetentionPickerState }) {
  const { pending } = picker;
  return (
    <div className="max-w-xs">
      <SelectField
        label={retentionLabel}
        placeholder={retentionLabel}
        value={String(picker.days)}
        onValueChange={picker.onChange}
        disabled={picker.busy}
      >
        {retentionOptions.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.text}
          </SelectItem>
        ))}
      </SelectField>
      {pending !== null && (
        <ConfirmDialog
          title={retentionConfirmTitle(pending.days)}
          body={retentionConfirmBody(pending.removed)}
          confirmLabel={retentionConfirmLabel}
          onConfirm={picker.onConfirm}
          onCancel={picker.onCancel}
        />
      )}
    </div>
  );
}
