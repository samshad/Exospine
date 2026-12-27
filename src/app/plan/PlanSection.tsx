import type { BookScope } from '@/domain';
import { Suspense } from 'react';

import type { PlanSectionEntry } from './plan-sections';

/** One section of the Plan page; it shows its own load error and Retry, and loads on first use. */
export function PlanSection({ entry, scope }: { entry: PlanSectionEntry; scope: BookScope }) {
  const { Section, label } = entry;
  return (
    <section aria-label={label}>
      <Suspense fallback={null}>
        <Section scope={scope} />
      </Suspense>
    </section>
  );
}
