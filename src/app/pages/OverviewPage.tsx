import { followingBookScope } from './following-book-scope';
import { OverviewComposed } from '../overview/OverviewComposed';

/** The Overview Workspace, following the Book scope. */
export const OverviewPage = followingBookScope(OverviewComposed);
