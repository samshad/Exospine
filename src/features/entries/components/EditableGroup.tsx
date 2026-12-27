import type { EditorField } from '@/domain';
import type { ReactNode } from 'react';

import type { EditorView } from '../model/entry-editor-mode';

/** Wraps a field so it is read-only (every control inside disabled) unless the mode allows it. */
export function EditableGroup({
  view,
  field,
  children,
}: {
  view: EditorView;
  field: EditorField;
  children: ReactNode;
}) {
  return (
    <fieldset disabled={!view.editable.has(field)} className="m-0 min-w-0 border-0 p-0">
      {children}
    </fieldset>
  );
}
