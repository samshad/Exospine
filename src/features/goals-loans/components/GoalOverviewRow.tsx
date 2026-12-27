import type { GoalCardModel } from '../model/goal-card';
import { GoalLink } from './GoalLink';

/** A Goal on the Overview card: name, meter and amount line only; no chips, deadline or pace. */
export function GoalOverviewRow({ card }: { card: GoalCardModel }) {
  return (
    <li className="rounded-lg border p-3">
      <GoalLink card={card} />
    </li>
  );
}
