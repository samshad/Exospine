/** What an editor route says it opens: a new item, or the saved one its id names. */
export interface EditorTarget<Id> {
  /** The route carries an id, so a saved item is being edited. */
  readonly editing: boolean;
  /** The parsed id; `ok` is false for an id that is not one (the editor cannot load). */
  readonly parsedId: { readonly ok: true; readonly value: Id } | { readonly ok: false } | null;
}

/** The editing flag and parsed id every item editor starts from (null id when the item is new). */
export function editorTarget<Id>(
  editId: string | undefined,
  parse: (text: string) => { readonly ok: true; readonly value: Id } | { readonly ok: false },
): EditorTarget<Id> {
  return { editing: editId !== undefined, parsedId: editId === undefined ? null : parse(editId) };
}
