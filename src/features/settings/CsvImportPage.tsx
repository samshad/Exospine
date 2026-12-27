import { ImportPage } from './components/ImportPage';
import { useCsvImportPage } from './hooks/use-csv-import-page';

/** Route-level page for `/settings/data-backup/import`. */
export function CsvImportPage() {
  const model = useCsvImportPage();
  return <ImportPage {...model} />;
}
