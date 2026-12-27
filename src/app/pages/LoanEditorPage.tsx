import { LoanEditor } from '@/features/goals-loans';
import { useParams } from 'react-router';

import { useBookScopeStore } from '../state/book-scope-store';
import { ModalEditorPage } from './ModalEditorPage';

/** The Loan editor dialog over the page the user was on. */
export function LoanEditorPage() {
  const { loanId } = useParams();
  const scope = useBookScopeStore((state) => state.scope);
  return (
    <ModalEditorPage
      fallback="/plan/loans"
      render={(onClose) => (
        <LoanEditor
          key={loanId ?? 'new'}
          onClose={onClose}
          scope={scope}
          {...(loanId === undefined ? {} : { loanId })}
        />
      )}
    />
  );
}
