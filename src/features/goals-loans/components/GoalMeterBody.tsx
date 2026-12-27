import { MoneyAmount, ProgressMeter } from '@/components/domain';

import type { GoalCardModel } from '../model/goal-card';
import { AMOUNT_WORD } from '../model/goal-text';

/** The meter and the amount line ("$480.00 left of $600.00") of a loaded card; nothing while Saved loads. */
export function GoalMeterBody({ card }: { card: GoalCardModel }) {
  const { stats } = card;
  if (stats === null) return null;
  return (
    <>
      <ProgressMeter ratio={stats.ratio} band="normal" label={null} name={card.name} />
      <span className="text-sm">
        <MoneyAmount value={stats.lead} currency={card.currency} /> {AMOUNT_WORD[stats.display]}{' '}
        <MoneyAmount value={card.target} currency={card.currency} />
      </span>
    </>
  );
}
