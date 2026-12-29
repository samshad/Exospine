import { hasIdShape } from '../id-shape';

/**
 * Ids worked out from other ids, the same on every Device. Auto-pay's are `<id>_n<number>` for a
 * next occurrence and `<id>_p` for an Installment's payment; past 64 characters the app used a
 * random id, so no chain goes on.
 */
const NEXT_SUFFIX = /_n(\d+)$/;
const PAYMENT_SUFFIX = '_p';
const LONGEST_ID = 64;

export function derivedNextId(id: string): string | null {
  const number = NEXT_SUFFIX.exec(id)?.[1];
  const next =
    number === undefined ? `${id}_n1` : id.replace(NEXT_SUFFIX, `_n${String(Number(number) + 1)}`);
  return next.length > LONGEST_ID ? null : next;
}

/** The Installment that the payment `id` was worked out from; null for any other id. */
export function derivedInstallmentId(id: string): string | null {
  return id.endsWith(PAYMENT_SUFFIX) ? id.slice(0, -PAYMENT_SUFFIX.length) : null;
}

export const derivedPaymentId = (installmentId: string): string =>
  `${installmentId}${PAYMENT_SUFFIX}`;

/** FNV-1a, 32 bits: not for secrets, only to tell long ids apart. */
function hashOf(text: string, seed: number): string {
  let hash = seed;
  for (let at = 0; at < text.length; at++) {
    hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * The id of an old version of the Custom Currency `id`, when another code holds `id`:
 * `<id>_<code>`, or the start of `id` and a hash of both when that has no id shape.
 */
export function derivedCurrencyId(id: string, code: string): string {
  const joined = `${id}_${code}`;
  if (hasIdShape(joined)) return joined;
  const both = `${id}\n${code}`;
  const start = id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  return `${start}_${hashOf(both, 0x811c9dc5)}${hashOf(both, 0x050c5d1f)}`;
}
