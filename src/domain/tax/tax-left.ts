/**
 * What is still to move between a person and the tax office for one filed period in one currency
 * (#706). `net` is the period's net tax (above 0: owed; below 0: comes back); `paid` is payments
 * less refunds. Above 0 is money still to pay, below 0 money still to come back.
 */
import type { Direction } from '../entries/entry-facts';
import type { MinorUnits } from '../money/money';
import { isTooLarge, TOO_LARGE, totalFromBigInt, type TotalAmount } from '../money/total-amount';

export function taxLeft(net: TotalAmount, paid: TotalAmount): TotalAmount {
  return isTooLarge(net) || isTooLarge(paid)
    ? TOO_LARGE
    : totalFromBigInt(BigInt(net) - BigInt(paid));
}

/** The amount a new payment (`outflow`) or refund (`inflow`) would record; null when there is none. */
export function amountLeftToRecord(
  net: TotalAmount,
  paid: TotalAmount,
  direction: Direction,
): MinorUnits | null {
  const left = taxLeft(net, paid);
  if (isTooLarge(left)) return null;
  const amount = direction === 'outflow' ? left : -left;
  return amount > 0 ? (amount as MinorUnits) : null;
}

/**
 * What can be recorded, payment first: the way the net goes, also once it is all paid, and the way
 * back when more moved than the net asks. None when the net is unknown.
 */
export function settlementDirections(net: TotalAmount, paid: TotalAmount): readonly Direction[] {
  if (isTooLarge(net)) return [];
  const left = taxLeft(net, paid);
  const signs = [net, isTooLarge(left) ? 0 : left];
  return (['outflow', 'inflow'] as const).filter((direction) =>
    signs.some((sign) => (direction === 'outflow' ? sign > 0 : sign < 0)),
  );
}
