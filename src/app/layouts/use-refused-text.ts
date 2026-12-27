import { useCategories } from '@/db';
import { refusedLaterText } from '@/domain/refused-later-text';
import type { Refusal } from '@/domain/refused-write';

import { useFormatting } from '@/components/domain';

/**
 * The sentence of a change refused later (ADR 0048). Null until the Category names and the money
 * format are known: a message is read aloud once.
 */
export function useRefusedText(): ((refusal: Refusal) => string) | null {
  const { settings, findCurrency, ready } = useFormatting();
  const categories = useCategories();
  if (!ready || categories.isPending) return null;
  const categoryName = (id: string) => categories.data?.find((c) => c.id === id)?.name ?? null;
  return (refusal) => refusedLaterText(refusal, { settings, findCurrency, categoryName });
}
