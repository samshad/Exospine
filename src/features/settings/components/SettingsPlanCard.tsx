import { PLAN_TEXT } from '@/shared/lib/common-texts';

import {
  BUDGET_TOTAL_SWITCH_CAPTION,
  BUDGET_TOTAL_SWITCH_LABEL,
  GOAL_TOTAL_SWITCH_CAPTION,
  GOAL_TOTAL_SWITCH_LABEL,
  PLAN_CARD_CAPTION,
} from '../model/settings-plan';
import { SettingsCard } from './SettingsCard';
import { SettingSwitchRow } from './ScheduledEntriesRows';

export interface SettingsPlanCardProps {
  readonly spent: boolean;
  readonly saved: boolean;
  readonly onToggle: (next: boolean) => void;
  readonly goalSaved: boolean;
  readonly goalFlash: boolean;
  readonly onToggleGoal: (next: boolean) => void;
}

/** The Settings "Plan" card: the per-device Budget and Goal total display switches (stories 109, 53). */
export function SettingsPlanCard({
  spent,
  saved,
  onToggle,
  goalSaved,
  goalFlash,
  onToggleGoal,
}: SettingsPlanCardProps) {
  return (
    <SettingsCard title={PLAN_TEXT} description={PLAN_CARD_CAPTION} contentClassName="space-y-4">
      <SettingSwitchRow
        id="budget-total-display-switch"
        label={BUDGET_TOTAL_SWITCH_LABEL}
        caption={BUDGET_TOTAL_SWITCH_CAPTION}
        checked={spent}
        disabled={false}
        saved={saved}
        onCheckedChange={onToggle}
      />
      <SettingSwitchRow
        id="goal-total-display-switch"
        label={GOAL_TOTAL_SWITCH_LABEL}
        caption={GOAL_TOTAL_SWITCH_CAPTION}
        checked={goalSaved}
        disabled={false}
        saved={goalFlash}
        onCheckedChange={onToggleGoal}
      />
    </SettingsCard>
  );
}
