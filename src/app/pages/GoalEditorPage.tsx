import { GoalEditor } from '@/features/goals-loans';
import { useParams } from 'react-router';

import { ModalEditorPage } from './ModalEditorPage';

/** The Goal editor dialog over the page the user was on. */
export function GoalEditorPage() {
  const { goalId } = useParams();
  return (
    <ModalEditorPage
      fallback="/plan/goals"
      render={(onClose) => (
        <GoalEditor
          key={goalId ?? 'new'}
          onClose={onClose}
          {...(goalId === undefined ? {} : { goalId })}
        />
      )}
    />
  );
}
