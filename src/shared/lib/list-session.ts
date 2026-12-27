/** The part of the filter that never goes in the address: kept for this tab's session only (ADR 0018). */
export interface ListSession {
  readonly search: string;
  readonly minAmount: string;
  readonly maxAmount: string;
  /** The marks the bounds are typed in; missing in a session saved before ADR 0047. */
  readonly typedMarks?: { readonly thousands: string; readonly decimal: string } | undefined;
}

export const EMPTY_SESSION: ListSession = { search: '', minAmount: '', maxAmount: '' };

/** True when the saved shape is a session part; anything else reads as empty. */
export function isSession(value: unknown): value is ListSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'search' in value &&
    typeof value.search === 'string' &&
    'minAmount' in value &&
    typeof value.minAmount === 'string' &&
    'maxAmount' in value &&
    typeof value.maxAmount === 'string'
  );
}

/** True when there is nothing to keep. */
export function isEmptySession(session: ListSession): boolean {
  return session.search === '' && session.minAmount === '' && session.maxAmount === '';
}
