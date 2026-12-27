import type { BookScope } from '@/domain';

import { DueStripView } from './components/DueStripView';
import { useDueStrip } from './hooks/use-due-strip';

/** The Overview Due Strip of the Book scope: the Container hook's result goes to the View. */
export function DueStrip({ scope }: { scope: BookScope }) {
  return <DueStripView state={useDueStrip(scope)} />;
}
