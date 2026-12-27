import { MoneyAmount } from '@/components/domain';

import type { DayNet } from '@/domain';

interface DayHeaderProps {
  label: string;
  nets: readonly DayNet[];
}

/** The label of one day and what it moved, per currency. */
export function DayHeader({ label, nets }: DayHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3 bg-muted/50 px-3 py-2 text-sm font-medium">
      <h2 className="text-sm font-medium">{label}</h2>
      <span className="flex flex-wrap justify-end gap-x-3">
        {nets.map((net) => (
          <MoneyAmount key={net.currency} value={net.amount} currency={net.currency} plusSign />
        ))}
      </span>
    </div>
  );
}
