import { AccountsPage } from '@/features/accounts';

import { followingBookScope } from './following-book-scope';

/** The Accounts Workspace, following the Book scope. */
export const AccountsListPage = followingBookScope(AccountsPage);
