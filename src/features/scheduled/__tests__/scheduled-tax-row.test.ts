import type { CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { testEntry } from '@/db/testing/entry-fixture';
import { buildScheduledGroups } from '../model/scheduled-page';

describe('a waiting tax payment on the Scheduled page (#706)', () => {
  it('is shown read-only, with the reason it cannot be paid', () => {
    const row = testEntry({
      kind: 'tax-settlement',
      categoryId: null,
      status: 'scheduled',
      dueOn: '2026-12-01' as CivilDate,
    });
    const [group] = buildScheduledGroups([row], '2026-12-26' as CivilDate, {
      accounts: [],
      books: [],
      categories: [],
    });
    expect(group?.items[0]).toMatchObject({ readOnly: true, marker: "Can't be paid" });
  });
});
