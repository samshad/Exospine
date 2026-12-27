import { LoansListPage as LoansPage } from '@/features/goals-loans';

import { followingBookScope } from './following-book-scope';

/** The Loans list, following the Book scope. */
export const LoansListPage = followingBookScope(LoansPage);
