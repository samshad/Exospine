import { type Account, type AccountId, parseAccountId } from '@/domain';

/** The Account a one-Account ledger is for; its name is null while unknown or deleted. */
export interface LedgerAccount {
  readonly name: string | null;
}

/**
 * The Account of a one-Account ledger (`rawId` from the address); no `rawId` is the all-Accounts ledger.
 * The id comes from the address, so the reads never widen to every Account while the Accounts load.
 */
export function ledgerOwner(
  rawId: string | undefined,
  accounts: readonly Account[] | undefined,
): { readonly id: AccountId | null; readonly account: LedgerAccount | null } {
  if (rawId === undefined) return { id: null, account: null };
  const parsed = parseAccountId(rawId);
  if (!parsed.ok) return { id: null, account: { name: null } };
  const found = accounts?.find((account) => account.id === parsed.value);
  return { id: parsed.value, account: { name: found?.name ?? null } };
}

/** The CSV download of the shown rows. */
export interface LedgerCsv {
  readonly busy: boolean;
  readonly download: () => void;
}
