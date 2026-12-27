/** The option equal to `raw`, or null: reads a stored or typed value as one of a fixed list. */
export function oneOf<T>(options: readonly T[], raw: unknown): T | null {
  return options.find((option) => option === raw) ?? null;
}
