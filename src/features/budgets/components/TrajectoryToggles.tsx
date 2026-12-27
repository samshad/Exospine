import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';

import type { TrajectoryCardModel, TrajectoryData } from '../model/trajectory-text';
import {
  MODE_OPTIONS,
  PRIOR_PERIODS_TEXT,
  RANGE_LABEL,
  RANGE_OPTIONS,
  VALUES_LABEL,
} from '../model/trajectory-text';

/** The trajectory card's three saved toggles (story 100): values, range and Prior periods. */
export function TrajectoryToggles({
  card,
  data,
}: {
  card: TrajectoryCardModel;
  data: TrajectoryData;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl
        label={VALUES_LABEL}
        options={MODE_OPTIONS}
        value={card.mode}
        onChange={data.onMode}
      />
      <SegmentedControl
        label={RANGE_LABEL}
        options={RANGE_OPTIONS}
        value={card.range}
        onChange={data.onRange}
        disabled={card.rangeLocked}
      />
      {card.repeating && (
        <Button
          type="button"
          variant={card.prior ? 'default' : 'outline'}
          size="sm"
          aria-pressed={card.prior}
          onClick={data.onPrior}
        >
          {PRIOR_PERIODS_TEXT}
        </Button>
      )}
    </div>
  );
}
