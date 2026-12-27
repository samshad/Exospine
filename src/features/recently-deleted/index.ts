/**
 * Public API of the `recently-deleted` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

export const RecentlyDeletedPage = lazyNamed(
  () => import('./RecentlyDeletedPage'),
  'RecentlyDeletedPage',
);

/** Reached by URL only for now (owner decisions D1, D2). */
export const routes: RouteObject[] = [lazyRoute('settings/recently-deleted', RecentlyDeletedPage)];
