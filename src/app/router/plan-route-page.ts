import { lazyNamed } from '@/shared/lib/lazy-page';

/** The Plan page, loaded on first visit; the route table and the dialog background share it. */
export const PlanRoutePage = lazyNamed(() => import('../pages/PlanRoutePage'), 'PlanRoutePage');
