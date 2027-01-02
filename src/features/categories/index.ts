/**
 * Public API of the `categories` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

export const ManageCategoriesPage = lazyNamed(
  () => import('./ManageCategoriesPage'),
  'ManageCategoriesPage',
);
export const SavedTitlesPage = lazyNamed(() => import('./SavedTitlesPage'), 'SavedTitlesPage');
const SuggestedCategoriesPage = lazyNamed(
  () => import('./SuggestedCategoriesPage'),
  'SuggestedCategoriesPage',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const CategoryEditor = lazyNamed(() => import('./CategoryEditor'), 'CategoryEditor');
export const SavedTitleEditor = lazyNamed(() => import('./SavedTitleEditor'), 'SavedTitleEditor');

/** Feature routes. */
export const routes: RouteObject[] = [
  lazyRoute('settings/categories', ManageCategoriesPage),
  lazyRoute('settings/saved-titles', SavedTitlesPage),
  lazyRoute('settings/categories/suggested', SuggestedCategoriesPage),
];
