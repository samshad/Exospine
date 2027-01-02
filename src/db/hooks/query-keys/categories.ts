import type { CategoryId, CivilDate } from '@/domain';

export const categoryKeys = {
  categories: ['categories'] as const,
  categoryEntryFacts: (id: CategoryId | null) => ['entries', 'category-facts', id] as const,
  categoryHelp: (today: CivilDate) => ['entries', 'category-help', today] as const,
};
