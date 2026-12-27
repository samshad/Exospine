import { TaxRateEditorView } from './components/TaxRateEditorView';
import { useTaxRateEditor } from './hooks/use-tax-rate-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function TaxRateEditor({ onClose, taxRateId }: { onClose: () => void; taxRateId?: string }) {
  return <TaxRateEditorView data={useTaxRateEditor(onClose, taxRateId)} />;
}
