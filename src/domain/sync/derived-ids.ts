/**
 * The Installment that the payment `id` was worked out from (`paymentIdOf` of `next-id.ts`, read
 * backwards); null for any other id.
 */
export function derivedInstallmentId(id: string): string | null {
  return id.endsWith('_p') ? id.slice(0, -'_p'.length) : null;
}
