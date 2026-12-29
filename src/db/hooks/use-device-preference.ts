import {
  useMutation,
  type UseMutationResult,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  type DevicePreferenceKey,
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';

export function useDevicePreference(key: DevicePreferenceKey): UseQueryResult<string | null> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.devicePreference(key),
    queryFn: () => getDevicePreference(client, key),
  });
}

export function useSetDevicePreference(): UseMutationResult<
  void,
  DbError,
  { key: DevicePreferenceKey; value: string }
> {
  const { tracker } = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value }) =>
      saveThroughTracker(tracker, saveKeys.preference(key), [
        setDevicePreferenceStatement(key, value),
      ]),
    onSuccess: (_data, { key }) =>
      queryClient.invalidateQueries({ queryKey: queryKeys.devicePreference(key) }),
  });
}

/** One saved choice: the stored text when it is one of `choices`, else the first (the default). The setter resolves once the write is saved. */
export function useDevicePreferenceChoice<T extends string>(
  key: DevicePreferenceKey,
  choices: readonly [T, ...T[]],
): readonly [T, (next: T) => Promise<void>] {
  const stored = useDevicePreference(key);
  const set = useSetDevicePreference();
  const value = choices.find((choice) => choice === stored.data) ?? choices[0];
  return [value, (next) => set.mutateAsync({ key, value: next })];
}
