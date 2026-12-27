import type { Book, BookScope, CivilDate } from '@/domain';

import { RecentActivityCard } from './components/RecentActivityCard';
import { useRecent } from './hooks/use-recent';

/** Recent Activity card: the latest 8 items since `from`, newest first. */
export function RecentActivity({
  scope,
  from,
  books,
}: {
  scope: BookScope;
  from: CivilDate;
  books: readonly Book[];
}) {
  return <RecentActivityCard data={useRecent(scope, from)} books={books} />;
}
