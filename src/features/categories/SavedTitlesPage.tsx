import { SavedTitlesView } from './components/SavedTitlesView';
import { useSavedTitlesPage } from './hooks/use-saved-titles-page';

/** Route container for `/settings/saved-titles`. */
export function SavedTitlesPage() {
  return <SavedTitlesView page={useSavedTitlesPage()} />;
}
