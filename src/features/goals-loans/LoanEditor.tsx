import type { BookScope } from '@/domain';

import { LoanEditorView } from './components/LoanEditorView';
import { useLoanEditor } from './hooks/use-loan-editor';

/** Route-level Loan editor: calls the Container hook and hands its result to the View. */
export function LoanEditor({
  onClose,
  loanId,
  scope,
}: {
  onClose: () => void;
  loanId?: string;
  scope: BookScope;
}) {
  const editId = loanId === undefined ? {} : { editId: loanId };
  return <LoanEditorView data={useLoanEditor(onClose, { scope, ...editId })} />;
}
