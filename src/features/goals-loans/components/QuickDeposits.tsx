import { Button } from '@/components/ui/button';

import type { QuickDepositsData } from '../model/quick-deposit';

/** The chips under a Goal's meter: +10, +50, +100 and Custom; each opens the New Entry editor prefilled. */
export function QuickDeposits({
  deposits,
  labelledBy,
}: {
  deposits: QuickDepositsData;
  /** The id of the Goal's name, which names the group. */
  labelledBy: string;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {deposits.chips.map((chip) => (
        <Button
          key={chip.label}
          type="button"
          variant="outline"
          className="h-11 min-w-16"
          disabled={!deposits.ready}
          onClick={() => {
            deposits.open(chip);
          }}
        >
          {chip.label}
        </Button>
      ))}
    </div>
  );
}
