import type { AccountId, EntryId, RecentlyDeletedItem, UtcMillis } from '@/domain';
import type { LostLinks } from '@/domain/recently-deleted/lost-link-text';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import {
  getBinItem,
  getGroupItems,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { listRestoredStartIds } from '../repositories/loans-repository';
import { type LinkKind, planLinkChoice } from '../repositories/recently-deleted-link-restore';
import {
  deleteForeverStatements,
  emptyAllStatements,
  planRestoreGroup,
  planRestoreItem,
  type RestoreOutcome,
} from '../repositories/recently-deleted-restore';
import type { RestoredRows } from '../repositories/restored-rows';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { useReadThenWrite } from './read-then-write';
import {
  type LateRestore,
  type RestoreAnswers,
  type RestorePlan,
  useCheckedRestore,
} from './use-checked-restore';

export type { LateRestore } from './use-checked-restore';

/** A restore plan's `filed` part: the Entries it puts back. None, so no part: the filings are not read. */
const filedRestore = async (client: ReadClient, back: RestoredRows, total: number) => {
  const { entries } = back;
  if (entries.length === 0) return {};
  const financed = {
    before: new Set<EntryId>(),
    after: await listRestoredStartIds(client, back),
  };
  const filed = { verb: 'restore' as const, before: [], after: entries, total, financed };
  return { filed };
};

export interface RestoreItemInput {
  itemId: string;
  /** The open Account picked when the original is closed; the Entry keeps its Book (D5). */
  targetAccountId?: AccountId;
}

/** The write of one item's Restore. A refusal that writes (another choice is still open) brings no Entry back, so nothing is checked. */
const itemWrite = (
  itemId: string,
  { statements, outcome }: Awaited<ReturnType<typeof planRestoreItem>>,
  item: RecentlyDeletedItem | null,
  now: UtcMillis,
): RestorePlan<RestoreOutcome> => ({
  key: saveKeys.recentlyDeleted(itemId),
  statements,
  result:
    outcome.kind === 'restored' && item !== null
      ? { ...outcome, comesBack: { items: [item], now, landed: outcome } }
      : outcome,
});

const itemAnswers: RestoreAnswers<unknown, RestoreOutcome> = {
  nothingLeft: ({ kind }) => kind === 'gone',
  cameBack: (landed, count) => (count > 0 ? landed : { kind: 'gone' }),
};

/** Restore one item; resolves to what happened, so a refusal can show its reason. */
export function useRestoreItem(
  onLate?: (late: LateRestore<RestoreItemInput, RestoreOutcome>) => void,
): UseMutationResult<RestoreOutcome, DbError, RestoreItemInput> {
  return useCheckedRestore<RestoreItemInput, RestoreOutcome>(
    async (client, { itemId, targetAccountId }, now) => {
      const item = await getBinItem(client, itemId);
      const plan = await planRestoreItem(client, itemId, now, targetAccountId);
      return { ...itemWrite(itemId, plan, item, now), ...(await filedRestore(client, plan, 1)) };
    },
    itemAnswers,
    onLate,
  );
}

export interface RestoreGroupResult {
  restored: number;
  /** Items skipped because something stops them; they stay in Recently Deleted. */
  kept: number;
  /** The links the restored items came back without. */
  lost?: LostLinks;
}

/** Restore all of one delete action in one transaction; conflicting items are skipped and counted. */
export function useRestoreGroup(
  onLate?: (late: LateRestore<string, RestoreGroupResult>) => void,
): UseMutationResult<RestoreGroupResult, DbError, string> {
  return useCheckedRestore<string, RestoreGroupResult>(
    async (client, groupId, now) => {
      const found = await getGroupItems(client, groupId);
      const { itemIds, statements, restored, kept, lost, ...rows } = await planRestoreGroup(
        client,
        groupId,
        now,
      );
      const landed = { restored, kept, ...(lost && { lost }) };
      const back = new Set(itemIds);
      const items = found.filter(({ id }) => back.has(id));
      return {
        key: saveKeys.recentlyDeletedGroup(groupId),
        statements,
        result: restored === 0 ? landed : { ...landed, comesBack: { items, now, landed } },
        ...(await filedRestore(client, rows, restored + kept)),
      };
    },
    {
      nothingLeft: (next) => next.restored + next.kept === 0,
      // What the plan kept may have been dropped for good since too, so it is counted again.
      cameBack: async ({ kept, lost }, restored, client, groupId) => ({
        restored,
        kept: kept === 0 ? 0 : (await getGroupItems(client, groupId)).length,
        ...(lost && { lost }),
      }),
    },
    onLate,
  );
}

/** Delete forever for one item; resolves to false when it was already gone. */
export function useDeleteForever(): UseMutationResult<boolean, DbError, string> {
  return useReadThenWrite(async (client, itemId, now) => {
    const item = await getBinItem(client, itemId);
    return {
      key: saveKeys.recentlyDeleted(itemId),
      statements: item === null ? [] : deleteForeverStatements(item, now),
      result: item !== null,
    };
  }, BIN_REFRESH);
}

/** Empty now: drops every item with its marker; resolves to how many went. */
export function useEmptyRecentlyDeleted(): UseMutationResult<number, DbError, void> {
  return useReadThenWrite(async (client, _input, now) => {
    const items = await listAllBinItems(client);
    return {
      key: saveKeys.recentlyDeletedEmpty,
      statements: emptyAllStatements(items, now),
      result: items.length,
    };
  }, BIN_REFRESH);
}

/**
 * Restore both, or restore without the link: an Entry whose Budget, Goal or Loan is in Recently
 * Deleted comes back with it in one write, or alone with that link cleared (input: bin item id).
 */
export function useRestoreLinkChoice(
  link: LinkKind,
  mode: 'with' | 'without',
  onLate?: (late: LateRestore<string, RestoreOutcome>) => void,
): UseMutationResult<RestoreOutcome, DbError, string> {
  return useCheckedRestore<string, RestoreOutcome>(
    async (client, itemId, now) => {
      const item = await getBinItem(client, itemId);
      const plan = await planLinkChoice(link, mode, client, itemId, now);
      return { ...itemWrite(itemId, plan, item, now), ...(await filedRestore(client, plan, 1)) };
    },
    itemAnswers,
    onLate,
  );
}
