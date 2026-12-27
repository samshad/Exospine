import type { UtcMillis } from '@/domain';
import {
  type QueryKey,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import type { SaveKey } from '../save/save-keys';
import { useDatabase } from './database-context';
import { usePlannedWrite, voidWrite } from './planned-write';

/** The read hook of one synced setting that has its own query key. */
export function useSettingRead<T>(
  queryKey: QueryKey,
  read: (client: ReadClient) => Promise<T>,
): UseQueryResult<T> {
  const { client } = useDatabase();
  return useQuery({ queryKey, queryFn: () => read(client) });
}

/** The write hook of one synced setting: saved at once, then its read refreshes. */
export function useSettingWrite<T>(
  saveKey: SaveKey,
  statement: (value: T, now: UtcMillis) => Statement,
  queryKey: QueryKey,
): UseMutationResult<void, DbError, T> {
  return usePlannedWrite(
    (value: T, now) => voidWrite(saveKey, [statement(value, now)]),
    [queryKey],
  );
}
