import { SegmentedControl } from '@/components/ui/segmented-control';
import type { Goal } from '@/domain';
import { NO_GOAL_TEXT } from '@/shared/lib/chip-text';
import { GOAL_TEXT } from '@/shared/lib/common-texts';

import type { GoalSlice } from '../../model/sections/goal';
import { LinkPickerField } from './LinkPickerField';

const WAYS = [
  { value: 'add', label: 'Add to goal' },
  { value: 'take-out', label: 'Take out of goal' },
] as const;

/** The Goal picker (03 §2.3.2 row 13); under it, a Transfer says which way the money goes. */
export function GoalSection({
  slice,
  goals,
  disabled,
  transfer,
  onChange,
}: {
  slice: GoalSlice;
  goals: readonly Goal[];
  disabled: boolean;
  transfer: boolean;
  onChange: (slice: GoalSlice) => void;
}) {
  const picked = goals.some((goal) => goal.id === slice.goalId);
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="self-stretch">
        <LinkPickerField
          id="entry-goal"
          label={GOAL_TEXT}
          noneText={NO_GOAL_TEXT}
          linkedId={slice.goalId}
          choices={goals}
          disabled={disabled}
          onChange={(goalId) => {
            // A Goal picked where none showed starts on adding, whatever was stored.
            onChange({ ...slice, goalId, takesOut: picked && slice.takesOut, removed: false });
          }}
        />
      </div>
      {transfer && picked && (
        <SegmentedControl
          label={GOAL_TEXT}
          options={WAYS}
          value={slice.takesOut ? 'take-out' : 'add'}
          onChange={(way) => {
            onChange({ ...slice, takesOut: way === 'take-out' });
          }}
          disabled={disabled}
        />
      )}
    </div>
  );
}
