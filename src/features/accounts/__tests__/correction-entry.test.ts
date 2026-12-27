import type { Account, CivilDate, EntryId, MinorUnits, UtcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildCorrectionEntry } from '../model/correction-entry';

const ACCOUNT = { id: 'a1', isClosed: false, currency: 'CAD', defaultBookId: null } as Account;
const outflow = { kind: 'correction', direction: 'outflow', amount: 500 as MinorUnits } as const;

describe('buildCorrectionEntry', () => {
  it('builds a Posted Balance Correction with the plan direction and amount', () => {
    const entry = buildCorrectionEntry({
      id: 'e1' as EntryId,
      account: ACCOUNT,
      plan: outflow,
      occurredOn: '2026-12-12' as CivilDate,
      title: '  ',
      now: 5 as UtcMillis,
    });
    expect(entry).toMatchObject({
      kind: 'balance-correction',
      status: 'posted',
      direction: 'outflow',
      amount: 500,
      occurredOn: '2026-12-12',
      title: 'Balance correction',
      categoryId: null,
    });
  });
});
