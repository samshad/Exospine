// @vitest-environment node
import { type EntryId } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { refreshLedger } from '../hooks/ledger-refresh';
import { queryKeys } from '../hooks/query-keys';

const OUT = 't-out' as EntryId;
const IN = 't-in' as EntryId;

describe('the key of the Attachment list', () => {
  it('names the Entry and its Transfer', () => {
    expect(queryKeys.entryAttachments({ entryId: OUT, transferGroup: 'tg-1' })).toEqual([
      'entries',
      'attachments',
      't-out',
      'tg-1',
    ]);
  });

  it('differs for an Entry before and after it becomes a Transfer', () => {
    const before = queryKeys.entryAttachments({ entryId: OUT, transferGroup: null });
    const after = queryKeys.entryAttachments({ entryId: OUT, transferGroup: 'tg-1' });
    expect(before).toEqual(['entries', 'attachments', 't-out', null]);
    expect(before).not.toEqual(after);
  });

  it('differs for another Entry', () => {
    expect(queryKeys.entryAttachments({ entryId: OUT, transferGroup: null })).not.toEqual(
      queryKeys.entryAttachments({ entryId: IN, transferGroup: null }),
    );
  });

  it('is refreshed with the Entry reads', async () => {
    const queries = new QueryClient();
    const key = queryKeys.entryAttachments({ entryId: OUT, transferGroup: 'tg-1' });
    queries.setQueryData(key, []);
    queries.setQueryData(['not-a-ledger-read'], []);
    await refreshLedger(queries);
    expect(queries.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queries.getQueryState(['not-a-ledger-read'])?.isInvalidated).toBe(false);
  });
});
