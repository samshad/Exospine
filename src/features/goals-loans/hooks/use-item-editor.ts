import { runSave } from '@/components/domain';
import { useSaveState } from '@/db';
import type { TouchedField } from '@/domain';
import {
  type OpenedRowHold,
  useWaitingSession,
  type WaitingSession,
} from '@/shared/hooks/use-waiting-session';
import { useState } from 'react';

/** What one Save needs of its editor. */
export interface ItemSaveRun {
  /** What the form checks against has loaded; until then Save does nothing. */
  readonly ready: boolean;
  /** Fields a blocked Save marks as touched, so their errors show. */
  readonly touchFields: readonly TouchedField[];
  /**
   * The write and its failure text, or a Save that runs through the session itself; null while the
   * form has a problem (Save marks the fields).
   */
  readonly request:
    | { write: () => Promise<unknown>; failedText: string | ((error: unknown) => string) }
    | ((session: WaitingSession) => void)
    | null;
}

/**
 * The form skeleton of an item editor: the edits over the stored (or new) form, the touched
 * fields, Dirty, the editor session and the Save run. The container adds what it loads and writes.
 */
export function useItemEditor<Form>({
  start,
  isDirty,
  onClose,
  waits = false,
  opened,
  keys = [],
}: {
  /** The form as stored, or the fresh one for a new item. */
  start: Form;
  isDirty: (form: Form, start: Form) => boolean;
  onClose: () => void;
  /** True: the form waits for a kept save, locked, and closes once it has landed. */
  waits?: boolean;
  /** With `waits`: the row the form edits, so that opened again it waits for an earlier save. */
  opened?: OpenedRowHold;
  /** With `waits`: the save keys of the form, so that it says why a save was refused. */
  keys?: readonly string[];
}) {
  const [edits, setEdits] = useState<Partial<Form>>({});
  const [touched, setTouched] = useState<ReadonlySet<TouchedField>>(new Set());
  const form: Form = { ...start, ...edits };
  const dirty = isDirty(form, start);
  const session = useWaitingSession(
    onClose,
    dirty,
    useSaveState().unsavedCount,
    waits ? opened : undefined,
    { keys, edits },
  );

  const save = ({ ready, touchFields, request }: ItemSaveRun) => {
    if (!ready || session.submitting.current) return;
    if (request === null) {
      setTouched(new Set(touchFields));
      return;
    }
    if (typeof request === 'function') request(session);
    else runSave(waits ? session : { run: session.run }, request.write, request.failedText);
  };

  return {
    form,
    touched,
    session,
    save,
    /** The part of the editor's data every item editor shares, ready to spread. */
    shared: {
      dirty,
      change: (patch: Partial<Form>) => {
        setEdits((current) => ({ ...current, ...patch }));
      },
      touch: (field: TouchedField) => {
        setTouched((current) => new Set(current).add(field));
      },
      ...(waits ? session.shown : session.controls),
    },
  };
}
