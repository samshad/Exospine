import type { CategoryId } from '@/domain';

export const categoryKeys = {
  categories: ['categories'] as const,
  categoryEntryFacts: (id: CategoryId | null) => ['entries', 'category-facts', id] as const,
};
