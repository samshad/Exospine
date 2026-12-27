import { EditorDialog } from '@/components/domain';
import { useRef } from 'react';

import type { GoalEditorData } from '../model/goal-editor';
import { DISCARD_TEXT, OPEN_FAILED_TEXT } from '../model/goal-text';
import { EditorTopActions } from './EditorTopActions';
import { GoalBasicsFields, GoalMoreOptions, RecurringContributionAction } from './GoalEditorFields';

/** The "New goal" or "Edit goal" dialog. */
export function GoalEditorView({ data }: { data: GoalEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <EditorDialog
      title={data.title}
      loadFailed={data.loadFailed ? OPEN_FAILED_TEXT : null}
      closeLabel="Close"
      editor={data}
      saveBlocked={data.invalid}
      formRef={formRef}
      fallbackFocus="#goal-name"
      discardMessage={DISCARD_TEXT}
    >
      {data.status === 'ready' && (
        <div className="flex flex-col gap-4">
          {data.editing && (
            <EditorTopActions
              saving={data.saving}
              onDelete={data.remove}
              archived={data.archived}
              onArchiveToggle={data.toggleArchive}
              extra={<RecurringContributionAction data={data} />}
            />
          )}
          <GoalBasicsFields data={data} />
          <GoalMoreOptions data={data} />
        </div>
      )}
    </EditorDialog>
  );
}
