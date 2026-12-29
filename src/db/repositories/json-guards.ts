import { isRecord } from '@/shared/lib/json-guards';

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
