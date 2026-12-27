import type { LoadState } from '@/shared/lib/load-status';
import { orderedItems } from '@/shared/lib/reorder';

/** What Manage shows of a kind of item: an id and the name that search and the row use. */
export interface ManageRow<Id extends string = string> {
  readonly id: Id;
  readonly name: string;
}

export interface ManageRowsModel<Item> {
  /** No item exists at all, open or archived. */
  readonly isEmpty: boolean;
  /** A search is typed and nothing matches, in either section. */
  readonly noMatch: boolean;
  readonly active: readonly Item[];
  readonly archived: readonly Item[];
}

export interface ManageRowsInput<Id extends string, Item extends ManageRow<Id>> {
  readonly open: readonly Item[];
  readonly archived: readonly Item[];
  /** The order the user dragged to and has not seen saved yet. */
  readonly held: readonly Id[] | null;
  /** The typed search; only its emptiness is read here, `matches` holds its text. */
  readonly search: string;
  /** Whether a name holds the typed search (`matchesSearch`, curried by the container). */
  readonly matches: (name: string) => boolean;
}

/** The open items in the held or saved order, the archived ones after, both filtered by name. */
export function manageRows<Id extends string, Item extends ManageRow<Id>>(
  input: ManageRowsInput<Id, Item>,
): ManageRowsModel<Item> {
  const { open, archived, held, search, matches } = input;
  const shown = (items: readonly Item[]) => items.filter((item) => matches(item.name));
  const active = shown(orderedItems(open, held));
  const inArchive = shown(archived);
  return {
    isEmpty: open.length === 0 && archived.length === 0,
    noMatch: search.trim() !== '' && active.length === 0 && inArchive.length === 0,
    active,
    archived: inArchive,
  };
}

/** What a Manage page's container hands its view. */
export interface ManageListData<Id extends string, Item> extends LoadState {
  readonly model: ManageRowsModel<Item> | null;
  readonly search: string;
  readonly onSearch: (search: string) => void;
  /** Drops the row `id` onto the place of the shown row at `index`; saved at once. */
  readonly onMoveTo: (id: Id, index: number) => void;
}
