import { SavedReportsListView } from './components/SavedReportsListView';
import { useSavedReportsList } from './hooks/use-saved-reports-list';

/** The "Saved Custom Reports" page at `/reports/saved` (it reads no Book, so it takes no props). */
export function SavedReportsList() {
  return <SavedReportsListView {...useSavedReportsList()} />;
}
