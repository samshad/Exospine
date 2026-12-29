import { ArchiveInsteadDialog, DeleteAction, EditorDialog, SwitchRow } from '@/components/domain';
import { TextField } from '@/components/domain/TextField';
import { TAX_RATE_FIELD_LABEL } from '@/domain';
import { Button } from '@/components/ui/button';
import { ARCHIVE_TEXT, UNARCHIVE_TEXT } from '@/shared/lib/manage-row-texts';
import { useRef } from 'react';

import type { TaxRateEditorData, TaxRateForm } from '../model/tax-rate-form';
import {
  ARCHIVED_DEFAULT_CAPTION,
  DISCARD_TEXT,
  LOAD_FAILED_TEXT,
} from '../model/tax-rate-messages';

/** The "Add Tax Rate" or "Edit Tax Rate" dialog. */
export function TaxRateEditorView({ data }: { data: TaxRateEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  const { form, errors, change } = data;
  const set = (key: 'name' | 'label' | 'rateText') => (value: string) => {
    change({ [key]: value } satisfies Partial<TaxRateForm>);
  };
  return (
    <EditorDialog
      title={data.title}
      loadFailed={data.loadFailed ? LOAD_FAILED_TEXT : null}
      closeLabel="Close"
      editor={data}
      formRef={formRef}
      fallbackFocus="#tax-rate-name"
      discardMessage={DISCARD_TEXT}
      footerStart={
        data.archive.visible ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={data.saving}
              onClick={data.archive.run}
            >
              {data.archive.isArchived ? UNARCHIVE_TEXT : ARCHIVE_TEXT}
            </Button>
            {data.remove.visible && (
              <DeleteAction variant="outline" disabled={data.saving} onDelete={data.remove.run} />
            )}
          </>
        ) : undefined
      }
      extra={<ArchiveInsteadDialog dialog={data.cantDelete} busy={data.saving} />}
    >
      {data.status === 'ready' && (
        <div className="flex flex-col gap-4">
          <TextField
            id="tax-rate-name"
            label="Name"
            value={form.name}
            error={errors.name}
            maxLength={100}
            onChange={set('name')}
          />
          <TextField
            id="tax-rate-label"
            label="Label"
            value={form.label}
            error={errors.label}
            maxLength={100}
            onChange={set('label')}
          />
          <TextField
            id="tax-rate-rate"
            label={TAX_RATE_FIELD_LABEL}
            value={form.rateText}
            error={errors.rate}
            inputMode="decimal"
            onChange={set('rateText')}
          />
          <SwitchRow
            id="tax-rate-default"
            label="Start new business entries with this rate"
            checked={form.isDefault}
            disabled={data.defaultLocked}
            {...(data.defaultLocked ? { note: ARCHIVED_DEFAULT_CAPTION } : {})}
            onChange={(isDefault) => {
              change({ isDefault });
            }}
          />
        </div>
      )}
    </EditorDialog>
  );
}
