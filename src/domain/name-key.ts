/** The most characters a named record's name can hold. */
export const NAME_MAX_LENGTH = 100;

/** What makes two names the same: case and outer spaces do not count. */
export const nameKey = (text: string): string => text.trim().toLowerCase();

/** The item that already has this name (case and outer spaces ignored), skipping the one being edited, or null. */
export function findNameClash<T extends { id: string; name: string }>(
  name: string,
  items: readonly T[],
  editingId: string | null,
): T | null {
  const key = nameKey(name);
  return items.find((item) => item.id !== editingId && nameKey(item.name) === key) ?? null;
}
