// @vitest-environment node
import { type EntryId } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { refreshLedger } from '../hooks/ledger-refresh';
import { queryKeys } from '../hooks/query-keys';

const A = 't-out' as EntryId;
const B = 't-in' as EntryId;

describe('the key of the Attachment list', () => {
  it('is the same for both orders of the ids', () => {
    expect(queryKeys.entryAttachments([A, B])).toEqual(queryKeys.entryAttachments([B, A]));
  });

  it('differs for other ids', () => {
    const both = queryKeys.entryAttachments([A, B]);
    expect(queryKeys.entryAttachments([A])).not.toEqual(both);
    expect(queryKeys.entryAttachments([A, 'e1' as EntryId])).not.toEqual(both);
  });

  it('is refreshed with the Entry reads', async () => {
    const queries = new QueryClient();
    const key = queryKeys.entryAttachments([A, B]);
    queries.setQueryData(key, []);
    queries.setQueryData(['not-a-ledger-read'], []);
    await refreshLedger(queries);
    expect(queries.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queries.getQueryState(['not-a-ledger-read'])?.isInvalidated).toBe(false);
  });
});
