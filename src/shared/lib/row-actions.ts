/** The row actions of a Manage page: each runs at once and does nothing while another is in flight. */
export interface RowActions<Item> {
  readonly busy: boolean;
  /** False hides the Archive icon; left out, it shows. */
  readonly canArchive?: boolean;
  readonly archive: (item: Item) => void;
  readonly unarchive: (item: Item) => void;
  readonly remove: (item: Item) => void;
}
