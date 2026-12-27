import { parseSavedReportId, type SavedReportId } from '@/domain';
import { newId } from '@/shared/lib/new-id';

/** A new Saved Report id. It throws if the id maker ever gives one that is not a Saved Report id, so no row goes without an id. */
export function newSavedReportId(): SavedReportId {
  const id = parseSavedReportId(newId());
  if (!id.ok) throw new Error('newId gave an id that is not a Saved Report id');
  return id.value;
}
