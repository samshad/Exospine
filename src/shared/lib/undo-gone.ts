/** Non-spec: the item was dropped (Delete forever, expiry) while the owner was looking at it. */
export const goneText = 'That item is no longer in Recently Deleted.';

/** {@link goneText} for an action on `items` items; a Transfer is one. */
export const goneTextFor = (items: number): string =>
  items > 1 ? 'Those items are no longer in Recently Deleted.' : goneText;

/**
 * An Undo of a delete that brought nothing back because what it deleted is gone for good: a read
 * of Recently Deleted found none of it there.
 */
export class UndoGoneError extends Error {
  /** How many items the delete action held; a Transfer is one. */
  readonly items: number;

  constructor(items: number) {
    super('The Undo was not written.');
    this.items = items;
  }
}
