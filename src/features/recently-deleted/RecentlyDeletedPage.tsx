import { RecentlyDeletedView } from './components/RecentlyDeletedView';
import { RetentionPicker } from './components/RetentionPicker';
import { useRecentlyDeletedPage } from './hooks/use-recently-deleted-page';
import { useRetentionPicker } from './hooks/use-retention-picker';

/** Route-level page for `/settings/recently-deleted`: calls the Container hooks and hands the result to the View. */
export function RecentlyDeletedPage() {
  const page = useRecentlyDeletedPage();
  const picker = useRetentionPicker(page.days);
  return <RecentlyDeletedView page={page} retentionPicker={<RetentionPicker picker={picker} />} />;
}
