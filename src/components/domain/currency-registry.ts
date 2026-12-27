import { type CurrencyInfo, ISO_REGISTRY } from '@/domain';

/** The one registry of built-in (ISO) currencies, shared by every currency control. */
export const currencyRegistry = ISO_REGISTRY;

/** Every built-in currency, A to Z by code. */
export const ISO_CURRENCIES: readonly CurrencyInfo[] = ISO_REGISTRY.all();
