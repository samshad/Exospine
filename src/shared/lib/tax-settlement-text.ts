/** What a payment to the tax office and a refund from it are called: the row tag, and their title (#706). */
export const taxSettlementName = (direction: 'inflow' | 'outflow') =>
  direction === 'outflow' ? 'Tax payment' : 'Tax refund';
