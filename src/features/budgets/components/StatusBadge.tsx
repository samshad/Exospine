import { Badge } from '@/components/ui/badge';
import type { ProgressStatus } from '@/domain';
import { cn } from 'cn';

import { STATUS_TEXT } from '../model/budget-text';

/** A Budget's status as a badge: red "Over", green "Reached", grey "On track" (plan §9 item 2). */
export function StatusBadge({ status }: { status: ProgressStatus }) {
  return (
    <Badge
      variant={status === 'over' ? 'destructive' : 'secondary'}
      className={cn(status === 'reached' && 'bg-green-600 text-white')}
    >
      {STATUS_TEXT[status]}
    </Badge>
  );
}
