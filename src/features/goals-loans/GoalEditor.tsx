import { GoalEditorView } from './components/GoalEditorView';
import { useGoalEditor } from './hooks/use-goal-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function GoalEditor({ onClose, goalId }: { onClose: () => void; goalId?: string }) {
  return <GoalEditorView data={useGoalEditor(onClose, goalId)} />;
}
