import { CATEGORY_GONE_TEXT } from '@/shared/lib/category-gone-text';

const GONE_TEXTS = {
  category: CATEGORY_GONE_TEXT,
  account: 'The account you chose was merged or deleted.',
} as const;

/** Under "Saved.": which picks of the Budget were not there any more; undefined when all were. */
export const goneChoicesText = (gone: readonly (keyof typeof GONE_TEXTS)[]): string | undefined =>
  gone.length === 0 ? undefined : gone.map((choice) => GONE_TEXTS[choice]).join(' ');
