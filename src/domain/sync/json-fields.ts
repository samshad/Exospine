/** What to put in a field's place; `undefined` leaves it and looks inside it. */
export type FieldChange = (key: string, field: unknown) => unknown;

/** `value` with fields changed at any depth; the same object when nothing changes. */
export function mapFields(value: unknown, change: FieldChange): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).map(([key, field]): [string, unknown] => [
    key,
    change(key, field) ?? mapFields(field, change),
  ]);
  if (entries.every(([key, next]) => Reflect.get(value, key) === next)) return value;
  return Array.isArray(value) ? entries.map(([, field]) => field) : Object.fromEntries(entries);
}

/** What a JSON text holds; null when it is not JSON. */
export function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** As `mapFields` on a JSON text; text that is not JSON stays as it is. */
export function mapJsonFields(text: string, change: FieldChange): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return text;
  }
  const next = mapFields(parsed, change);
  return next === parsed ? text : JSON.stringify(next);
}
