import type { Attachment, EntryId } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { listAttachments } from '../repositories/attachments-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** The stored Attachments of an Entry, and of both halves of its Transfer; off while null. */
export function useEntryAttachments(
  of: { readonly entryId: EntryId; readonly transferGroup: string | null } | null,
): UseQueryResult<Attachment[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey:
      of === null ? [...queryKeys.entries, null, 'attachments'] : queryKeys.entryAttachments(of),
    queryFn: () => (of === null ? [] : listAttachments(client, of)),
    enabled: of !== null,
  });
}
