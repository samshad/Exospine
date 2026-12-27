import { AccountEditorView } from './components/AccountEditorView';
import { useAccountEditor } from './hooks/use-account-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function AccountEditor({ onClose, accountId }: { onClose: () => void; accountId?: string }) {
  return <AccountEditorView data={useAccountEditor(onClose, accountId)} />;
}
