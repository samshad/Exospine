import { type Account, type CurrencyCode, type CurrencyInfo, orderCurrencies } from '@/domain';

/** Every currency in picker order: Main Currency, then the Accounts' currencies, then the rest. */
export function currencyChoices(
  all: readonly CurrencyInfo[],
  accounts: readonly Account[],
  main: CurrencyCode | null | undefined,
): CurrencyInfo[] {
  return orderCurrencies(
    all,
    accounts.map((account) => account.currency),
    main,
  );
}
