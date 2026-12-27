import { PlanPage } from '../plan/PlanPage';
import { followingBookScope } from './following-book-scope';

/** The Plan Workspace, following the Book scope. Reach it only through `lazyNamed`. */
export const PlanRoutePage = followingBookScope(PlanPage);
