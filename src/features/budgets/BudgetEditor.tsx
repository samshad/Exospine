import type { BookScope } from '@/domain';

import { BudgetEditorView } from './components/BudgetEditorView';
import { useBudgetEditor } from './hooks/use-budget-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function BudgetEditor({
  onClose,
  budgetId,
  scope,
}: {
  onClose: () => void;
  budgetId?: string;
  scope: BookScope;
}) {
  return (
    <BudgetEditorView
      data={useBudgetEditor(onClose, {
        scope,
        ...(budgetId === undefined ? {} : { editId: budgetId }),
      })}
    />
  );
}
