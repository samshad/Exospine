/** The standalone Year ledger page of one Account (docs/srs/03 §2.6.3); the Account's page and the Account Year picker both link here. */
export const accountYearLedgerPath = (accountId: string): string =>
  `/accounts/${accountId}/year-ledger`;
