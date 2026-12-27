/**
 * Public API of the `entries` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import { lazyNamed } from '@/shared/lib/lazy-page';

export type { ListAddress } from './hooks/use-list-filter';

/** The Entries list loads the first time it opens (its filter bar and panel are most of the weight); wrap it in `Suspense` (blank fallback). */
export const EntriesPage = lazyNamed(() => import('./EntriesPage'), 'EntriesPage');

/** The Entry editor loads the first time it opens; wrap it in `Suspense` (blank fallback). */
export const EntryEditor = lazyNamed(() => import('./EntryEditor'), 'EntryEditor');
