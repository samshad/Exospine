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
