import { type EntryId, parseEntryId } from '@/domain';
import { newId } from '@/shared/lib/new-id';

/** A new Entry id. It throws if the id maker ever gives one that is not an Entry id, so no row goes without an id. */
export function newEntryId(): EntryId {
  const id = parseEntryId(newId());
  if (!id.ok) throw new Error('newId gave an id that is not an Entry id');
  return id.value;
}
