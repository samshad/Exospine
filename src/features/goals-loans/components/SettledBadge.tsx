import { Badge } from '@/components/ui/badge';

import { SETTLED_TEXT } from '../model/loan-text';

/** The "Settled" badge of a settled Loan: on its card and on its Manage row, active or archived. */
export function SettledBadge({ settled }: { settled: boolean }) {
  return settled ? <Badge variant="secondary">{SETTLED_TEXT}</Badge> : null;
}
