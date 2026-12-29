import type { RecentlyDeletedItem } from '@/domain';
import type { LostLinks } from '@/domain/recently-deleted/lost-link-text';

import type { ReadClient } from '../client/db-client';
import { BUDGET_LINK_GONE } from './recently-deleted-budget-statements';
import { GOAL_LINK_UNFIT } from './recently-deleted-goal-statements';
import { entriesOf } from './restore-guards';

/**
 * The Entry rows of `items` with the links a write can drop. A Transfer half never loses its Budget
 * link, and a `linked` Budget is live again when the row comes back.
 */
const linkRows = (items: readonly RecentlyDeletedItem[], linked?: RecentlyDeletedItem) =>
  items.flatMap((item) =>
    entriesOf(item).map(({ goalId, currency, manualBudgetId }) => ({
      item_id: item.id,
      goal_id: goalId,
      currency,
      manual_budget_id:
        item.itemType === 'transfer' || manualBudgetId === linked?.itemId ? null : manualBudgetId,
    })),
  );

/** What `items` lose when they come back now; undefined when nothing. `linked` comes back first, in the same write. */
export async function lostLinks(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
  linked?: RecentlyDeletedItem,
): Promise<LostLinks | undefined> {
  const rows = linkRows(items, linked);
  if (rows.every((row) => row.goal_id === null && row.manual_budget_id === null)) return undefined;
  // The rows are read as `entries`, so the rules of the UPDATEs that drop the links apply as they are.
  const [found] = await client.query<{ budget: number; goal: number }>(
    `SELECT COUNT(DISTINCT CASE WHEN ${BUDGET_LINK_GONE} THEN entries.item_id END) AS budget,
        COUNT(DISTINCT CASE WHEN ${GOAL_LINK_UNFIT} THEN entries.item_id END) AS goal
      FROM (SELECT json_extract(value, '$.item_id') AS item_id,
          json_extract(value, '$.goal_id') AS goal_id,
          json_extract(value, '$.currency') AS currency,
          json_extract(value, '$.manual_budget_id') AS manual_budget_id
        FROM json_each(?)) AS entries`,
    [JSON.stringify(rows)],
  );
  return found !== undefined && found.budget + found.goal > 0 ? found : undefined;
}
