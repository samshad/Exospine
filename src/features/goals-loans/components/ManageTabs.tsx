import { SegmentedControl } from '@/components/ui/segmented-control';
import { GOALS_TEXT, LOANS_TEXT } from '@/shared/lib/common-texts';
import { useNavigate } from 'react-router';

import { GOALS_MANAGE_PATH } from '../model/goal-text';
import { LOANS_MANAGE_PATH, MANAGE_LIST_TEXT } from '../model/loan-text';

export type ManageTab = 'goals' | 'loans';

const OPTIONS: readonly { value: ManageTab; label: string }[] = [
  { value: 'goals', label: GOALS_TEXT },
  { value: 'loans', label: LOANS_TEXT },
];

const PATHS: Record<ManageTab, string> = { goals: GOALS_MANAGE_PATH, loans: LOANS_MANAGE_PATH };

/**
 * The "Goals" | "Loans" switch of Manage (03 §2.5.7). Each tab is its own address, so the other
 * tab opens fresh (its search cleared) and Back does not stack up switches. It wraps on a narrow screen.
 */
export function ManageTabs({ active }: { active: ManageTab }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl
        label={MANAGE_LIST_TEXT}
        options={OPTIONS}
        value={active}
        onChange={(tab) => {
          if (tab !== active) void navigate(PATHS[tab], { replace: true });
        }}
      />
    </div>
  );
}
