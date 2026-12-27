/**
 * Public API of the `overview` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import { lazyNamed } from '@/shared/lib/lazy-page';

export const OverviewScreen = lazyNamed(() => import('./OverviewScreen'), 'OverviewScreen');

export type { OverviewSlots } from './OverviewScreen';
