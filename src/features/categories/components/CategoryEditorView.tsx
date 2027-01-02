import {
  ArchiveInsteadDialog,
  DeleteDialog,
  EditorDialog,
  MergeConfirmDialog,
  MergePickerDialog,
} from '@/components/domain';
import { useRef } from 'react';

import type { CategoryEditorData } from '../model/category-editor-data';
import { DISCARD_TEXT, LOAD_FAILED_TEXT } from '../model/category-messages';
import { CategoryEditorFields } from './CategoryEditorFields';
import { KindSwitchDialog } from './KindSwitchDialog';
import { ParentPickerDialog } from './ParentPickerDialog';

/** The "New category", "New subcategory", "Edit category" or "Edit subcategory" dialog. */
export function CategoryEditorView({ data }: { data: CategoryEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <EditorDialog
      title={data.title}
      loadFailed={data.loadFailed ? LOAD_FAILED_TEXT : null}
      closeLabel="Back to categories"
      editor={data}
      saveBlocked={data.note !== null}
      formRef={formRef}
      fallbackFocus="#category-name"
      discardMessage={DISCARD_TEXT}
      extra={
        <>
          <ArchiveInsteadDialog dialog={data.remove.dialog} busy={data.remove.busy} />
          <MergePickerDialog
            open={data.merge.picker.open}
            title={data.merge.picker.title}
            emptyText={data.merge.picker.emptyText}
            options={data.merge.picker.options.map(({ category, label }) => ({
              key: category.id,
              value: category,
              label,
            }))}
            searchIn={data.merge.picker.searchIn}
            onSelect={data.merge.pick}
            onClose={data.merge.closePicker}
          />
          <MergeConfirmDialog
            open={data.merge.confirm.open}
            title={data.merge.confirm.title}
            body={data.merge.confirm.body}
            lines={data.merge.confirm.lines}
            merging={data.merge.merging}
            ready={data.merge.confirm.ready}
            onConfirm={data.merge.confirmMerge}
            onClose={data.merge.closeConfirm}
          />
          <KindSwitchDialog
            text={data.kindSwitch.text}
            onCancel={data.kindSwitch.cancel}
            onConfirm={data.kindSwitch.confirm}
            onCloseAutoFocus={data.kindSwitch.onCloseAutoFocus}
          />
          {data.kindSwitch.refusal !== null && (
            <DeleteDialog
              open
              title={data.kindSwitch.refusal.title}
              message={data.kindSwitch.refusal.text}
              cancelLabel={data.kindSwitch.refusal.cancel}
              // The second click of a double-click on "Save" lands beside the refusal.
              closeOnOutsidePress={false}
              pressGuard
              onClose={data.kindSwitch.cancel}
              onCloseAutoFocus={data.kindSwitch.onCloseAutoFocus}
              actions={[]}
            />
          )}
          <ParentPickerDialog
            open={data.parentPickerOpen}
            choices={data.parentChoices}
            selectedId={data.form.parentId}
            onPick={data.pickParent}
            onClose={data.closeParentPicker}
          />
        </>
      }
    >
      {data.status === 'ready' && <CategoryEditorFields data={data} />}
    </EditorDialog>
  );
}
