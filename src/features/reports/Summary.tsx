import type { BookScope } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';

import { SummaryView } from './components/SummaryView';
import { useSummary } from './hooks/use-summary';

/**
 * The Summary screen: one block per currency for a chosen period. Behind an Entry editor (`address`
 * given) it only reads. Nothing shows until the Cycle start day is read, so no Cycle is worked out
 * from the default day.
 */
export function SummaryReport({ scope, address }: { scope: BookScope; address?: PageAddress }) {
  const { ready, picker, data } = useSummary(scope, address);
  return ready ? <SummaryView picker={picker} data={data} /> : null;
}
