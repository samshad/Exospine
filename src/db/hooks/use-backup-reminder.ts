import type { BackupReminderFacts } from '@/domain';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';

import { getBackupReminderFacts } from '../repositories/backup-reminder-query';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** The Backup Reminder's facts; any write or Backup through the Save Tracker refreshes them. */
export function useBackupReminderFacts(): UseQueryResult<BackupReminderFacts> {
  const { client, tracker } = useDatabase();
  const queryClient = useQueryClient();
  useEffect(
    () =>
      tracker.subscribe(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.backupReminderFacts });
      }),
    [tracker, queryClient],
  );
  return useQuery({
    queryKey: queryKeys.backupReminderFacts,
    queryFn: () => getBackupReminderFacts(client),
  });
}
