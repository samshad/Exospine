import { FormattingView } from './components/FormattingView';
import { useFormattingPage } from './hooks/use-formatting-page';

/** Route-level page for `/settings/formatting`. */
export function FormattingPage() {
  const state = useFormattingPage();
  return <FormattingView {...state} />;
}
