import type { BookScope } from '@/domain';
import { PLAN_TEXT } from '@/shared/lib/common-texts';

import { PlanSection } from './PlanSection';
import { PLAN_SECTIONS } from './plan-sections';

/** The Plan Workspace: its title, then each registered section in order, following the Book scope. */
export function PlanPage({ scope }: { scope: BookScope }) {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold">{PLAN_TEXT}</h1>
      </header>
      {PLAN_SECTIONS.map((entry) => (
        <PlanSection key={entry.id} entry={entry} scope={scope} />
      ))}
    </div>
  );
}
