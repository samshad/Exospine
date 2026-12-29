/**
 * The ids Auto-pay works out from an id: `<id>_n<number>` for a next occurrence and `<id>_p` for
 * an Installment's payment. Past 64 characters the app used a random id, so no chain goes on.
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
