/**
 * Public API of the `books` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

export const BooksPage = lazyNamed(() => import('./BooksPage'), 'BooksPage');

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const BookEditor = lazyNamed(() => import('./BookEditor'), 'BookEditor');

/** Feature routes. */
export const routes: RouteObject[] = [lazyRoute('settings/books', BooksPage)];
