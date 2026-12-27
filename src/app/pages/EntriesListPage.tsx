import { EntriesPage } from '@/features/entries';

import { followingBookScope } from './following-book-scope';

/** The Entries Workspace, following the Book scope. Behind an editor dialog it gets that page's `address`. */
export const EntriesListPage = followingBookScope(EntriesPage);
