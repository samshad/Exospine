/** A parsed JSON object. */
export type Json = Record<string, unknown>;

/** True for a plain JSON object (not null, not a list). */
export const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A JSON string. */
export const isText = (value: unknown): value is string => typeof value === 'string';
/** A JSON number. */
export const isCount = (value: unknown): value is number => typeof value === 'number';
/** A JSON boolean. */
export const isFlag = (value: unknown): value is boolean => typeof value === 'boolean';
/** A check that also lets null through. */
export const nullable =
  <T>(check: (value: unknown) => value is T) =>
  (value: unknown): value is T | null =>
    value === null || check(value);

/** Every element read, or null when any one is unreadable. */
export function allOf<T>(raw: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw)) return null;
  const items = raw.map(read);
  return items.every((item) => item !== null) ? items : null;
}

/** What a stored column holds: text or a number, `?` when it may also be null. */
export type ColumnKind = 'text' | 'number' | 'text?' | 'number?';

function isCell(kind: ColumnKind, cell: unknown): boolean {
  if (cell === null) return kind.endsWith('?');
  return typeof cell === (kind.startsWith('text') ? 'string' : 'number');
}

/** The value as a stored row when every column in `kinds` holds what it should; else null. */
export function rowOfKinds<Row>(
  kinds: Record<keyof Row & string, ColumnKind>,
  value: unknown,
): Row | null {
  if (!isRecord(value)) return null;
  const valid = Object.entries<ColumnKind>(kinds).every(([column, kind]) =>
    isCell(kind, value[column]),
  );
  return valid ? (value as Row) : null;
}
