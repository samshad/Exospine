import { BudgetEditor } from '@/features/budgets';
import { useParams } from 'react-router';

import { useBookScopeStore } from '../state/book-scope-store';
import { ModalEditorPage } from './ModalEditorPage';

/** The Budget editor dialog over the page the user was on. */
export function BudgetEditorPage() {
  const { budgetId } = useParams();
  const scope = useBookScopeStore((state) => state.scope);
  return (
    <ModalEditorPage
      fallback="/plan/budgets"
      render={(onClose) => (
        <BudgetEditor
          key={budgetId ?? 'new'}
          onClose={onClose}
          scope={scope}
          {...(budgetId === undefined ? {} : { budgetId })}
        />
      )}
    />
  );
}
