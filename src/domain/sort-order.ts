/** List order for Books and Categories: the stored position, then the id, the same on every screen. */
export const bySortOrder = (
  a: { readonly id: string; readonly sortOrder: number },
  b: { readonly id: string; readonly sortOrder: number },
): number => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);
