import type { SavedTitle, SavedTitleId, UtcMillis } from '@/domain';
import { useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';

import type { DbError, Statement } from '../client/db-client';
import {
  createSavedTitleStatement,
  deleteSavedTitleStatements,
  listSavedTitles,
  updateSavedTitleStatement,
} from '../repositories/saved-titles-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { type UnaskedWrite, usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';

export function useSavedTitles(): UseQueryResult<SavedTitle[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.savedTitles,
    queryFn: () => listSavedTitles(client),
  });
}

/** One Saved Title write; every one refreshes the Saved Titles list. */
function useSavedTitleWrite<Input>(
  plan: (input: Input, now: UtcMillis) => UnaskedWrite<void>,
): UseMutationResult<void, DbError, Input> {
  return usePlannedWrite(plan, [queryKeys.savedTitles]);
}

/** A create or edit of one rule: one save key per Saved Title. */
function useSavedTitleRowWrite(
  statement: (title: SavedTitle, now: UtcMillis) => Statement,
): UseMutationResult<void, DbError, SavedTitle> {
  return useSavedTitleWrite((title: SavedTitle, now) =>
    voidWrite(saveKeys.savedTitle(title.id), [statement(title, now)]),
  );
}

export function useCreateSavedTitle(): UseMutationResult<void, DbError, SavedTitle> {
  return useSavedTitleRowWrite(createSavedTitleStatement);
}

export function useUpdateSavedTitle(): UseMutationResult<void, DbError, SavedTitle> {
  return useSavedTitleRowWrite(updateSavedTitleStatement);
}

/** Deletes a Saved Title for good: a Delete Marker, no Recently Deleted copy, no Undo. */
export function useDeleteSavedTitle(): UseMutationResult<void, DbError, SavedTitleId> {
  return useSavedTitleWrite((id: SavedTitleId, now) =>
    voidWrite(saveKeys.savedTitleDelete(id), deleteSavedTitleStatements(id, now)),
  );
}
