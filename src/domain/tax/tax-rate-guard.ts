import { err, ok, type Result } from '../result';
import {
  DELETED_ITEMS_USAGE_LABEL,
  ENTRIES_USAGE_LABEL,
  usageMessage,
  type UsageLabel,
} from '../usage-message';

/** How many things use the Tax Rate, per kind of use. */
export type TaxRateUsage = Readonly<{ entries: number; deletedItems: number }>;

/** In the order the message lists them. */
export const TAX_RATE_USAGE_LABELS: readonly UsageLabel<keyof TaxRateUsage>[] = [
  ENTRIES_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
];

/** An Entry or a Recently Deleted item naming the rate keeps it. */
export function checkTaxRateDelete(usage: TaxRateUsage): Result<true, 'in-use'> {
  if (usage.entries > 0 || usage.deletedItems > 0) return err('in-use');
  return ok(true);
}

/** `'12 entries and 1 deleted item in Recently Deleted use it.'`; nothing using it gives ''. */
export function taxRateCantDeleteMessage(usage: TaxRateUsage): string {
  return usageMessage(usage, TAX_RATE_USAGE_LABELS);
}
