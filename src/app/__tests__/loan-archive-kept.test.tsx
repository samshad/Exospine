/** Archive and Restore of a Loan beside a write that waits, or whose answer was lost (#663). */
import type { Statement } from '@/db';
import { readLoanRows } from '@/db/repositories/loan-rows-read';
import {
  archiveLoanStatements,
  restoreLoanStatements,
} from '@/db/repositories/loan-writes-repository';
import { getLoan } from '@/db/repositories/loans-repository';
import type { CivilDate, EntryId, LoanId } from '@/domain';
import { utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { archived, COUNT, FLEXIBLE, openArchived } from './helpers/archived-loan-edit';
import { installmentLoanSeed } from './helpers/installment-seed';
import { CHANGED, loanSet, paid, UNCHECKED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const L1 = 'l1' as LoanId;
const flexibleOpen = (): Statement[] => [
  ...archived(null, FLEXIBLE),
  { sql: "UPDATE loans SET is_archived = 0, is_pinned = 1 WHERE id = 'l1'" },
];

async function open(seed: readonly Statement[]) {
  const app = await openArchived(seed);
  const press = async (button: string, dialog: string | null, answer: string) => {
    await app.go('/plan/loans/l1');
    await app.user.click(await screen.findByRole('button', { name: button }));
    await app.settle();
    if (dialog !== null) {
      const ask = within(await screen.findByRole('dialog', { name: dialog }));
      await app.user.click(ask.getByRole('button', { name: answer }));
      await app.settle();
    }
  };
  const current = async () => {
    const loan = await getLoan({ query: app.query }, L1);
    if (loan === null) throw new Error('The Loan is gone.');
    return loan;
  };
  return {
    ...app,
    pressArchive: () => press('Archive', 'Archive loan?', 'Archive loan'),
    pressRestore: (asks = true) =>
      press('Restore', asks ? 'Turn the plan back on?' : null, 'Turn plan back on'),
    /** Another tab archives, or restores with the plan. */
    archiveElsewhere: async () => {
      const { waiting } = await readLoanRows({ query: app.query }, L1);
      const { loan } = await current();
      await app.meanwhile(archiveLoanStatements(loan, waiting, 'other', utcMillis(Date.now())));
    },
    restoreElsewhere: async () => {
      let row = 0;
      const nextId = () => `r${String((row += 1))}` as EntryId;
      const input = { firstOn: '2027-01-05' as CivilDate, withPlan: true };
      const now = utcMillis(Date.now());
      const stored = {
        current: await current(),
        rows: await readLoanRows({ query: app.query }, L1),
      };
      await app.meanwhile(restoreLoanStatements(stored, input, 'other', nextId, now));
    },
    failures: () => app.said().filter((text) => text.startsWith('Couldn')),
  };
}

const FOUR = [25000, 25000, 25000, 25000];
const SIX = { waits: [], archived: 1, remembered: 6, total: 6 };

describe('Archive', () => {
  it('row 4: an edit to 6 waits, then Archive waits: 6 are removed and remembered', async () => {
    const app = await open(installmentLoanSeed());
    await app.type(COUNT, '6');
    app.refuse();
    await app.save();
    await app.close();
    await app.pressArchive();
    await app.mend();
    expect(await app.stored()).toMatchObject(SIX);
    expect(app.failures()).toEqual([]);
    expect(app.unsaved()).toBe(0);
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toHaveLength(6);
  });

  it('row 5: the answer of the edit was lost, then Archive: nothing waits', async () => {
    const app = await open(installmentLoanSeed());
    await app.type(COUNT, '6');
    app.loseAnswer();
    await app.save();
    await app.close();
    await app.pressArchive();
    await app.mend();
    expect(await app.stored()).toMatchObject(SIX);
    expect(app.unsaved()).toBe(0);
  });

  it('row 6: Archive waits, then an edit waits: archived, and the edit is told', async () => {
    const app = await open(installmentLoanSeed());
    app.refuse();
    await app.pressArchive();
    await app.reopen('Car loan');
    await app.type(COUNT, '6');
    await app.save();
    await app.close();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4 });
    expect(app.failures()).toEqual([CHANGED('Car loan')]);
  });

  it('row 11: a payment landed while Archive waits: the count fits the rows it removes', async () => {
    const app = await open(installmentLoanSeed());
    app.refuse();
    await app.pressArchive();
    await app.meanwhile([
      {
        sql: `DELETE FROM entries WHERE id = (SELECT id FROM entries
          WHERE loan_id = 'l1' AND status = 'scheduled' LIMIT 1)`,
      },
      ...paid(),
    ]);
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 3 });
  });

  it('landed with a lost answer, then restored elsewhere: never archived again', async () => {
    const app = await open(installmentLoanSeed());
    app.loseAnswer();
    await app.pressArchive();
    await app.restoreElsewhere();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: FOUR, archived: 0, remembered: null });
    expect(app.failures()).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('the same for a Flexible Loan, which leaves no proof: nothing is written, and it is told', async () => {
    const app = await open(flexibleOpen());
    app.loseAnswer();
    await app.pressArchive();
    await app.restoreElsewhere();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 0 });
    expect(app.failures()).toEqual([UNCHECKED('Car loan')]);
    expect(app.unsaved()).toBe(0);
  });

  it('ordinary, and with a lost answer alone: archived once, no word of a failure', async () => {
    const app = await open(installmentLoanSeed());
    app.loseAnswer();
    await app.pressArchive();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4 });
    expect(app.failures()).toEqual([]);
    await app.pressRestore();
    expect(await app.stored()).toMatchObject({ waits: FOUR, archived: 0, remembered: null });
  });
});

describe('Restore', () => {
  it('row 7: Restore waits, and the amount is changed meanwhile: the plan is for the new amount', async () => {
    const app = await open(archived(4));
    app.refuse();
    await app.pressRestore();
    await app.meanwhile([
      loanSet('principal = 120000'),
      {
        sql: `UPDATE entries SET amount = 120000, updated_at = updated_at + 1
          WHERE loan_id = 'l1' AND kind = 'loan-principal'`,
      },
    ]);
    await app.mend();
    expect(await app.stored()).toMatchObject({
      waits: [30000, 30000, 30000, 30000],
      archived: 0,
      remembered: null,
    });
    expect(app.failures()).toEqual([]);
  });

  it('row 7, the other order: an edit to 5 waits, then Restore waits: one set of 5', async () => {
    const app = await open(archived(4));
    await app.type(COUNT, '5');
    app.refuse();
    await app.save();
    await app.close();
    await app.pressRestore();
    await app.mend();
    expect(await app.stored()).toMatchObject({
      waits: [20000, 20000, 20000, 20000, 20000],
      archived: 0,
      total: 5,
    });
    expect(app.failures()).toEqual([]);
  });

  it('landed with a lost answer, then archived elsewhere: never restored again', async () => {
    const app = await open(archived(4));
    app.loseAnswer();
    await app.pressRestore();
    await app.archiveElsewhere();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4 });
    expect(app.failures()).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('the same for a Flexible Loan: it stays archived, and it is told', async () => {
    const app = await open(archived(null, FLEXIBLE));
    app.loseAnswer();
    await app.pressRestore(false);
    await app.archiveElsewhere();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1 });
    expect(app.failures()).toEqual([UNCHECKED('Car loan')]);
  });

  it('restored elsewhere while Restore waits: one set only', async () => {
    const app = await open(archived(4));
    app.refuse();
    await app.pressRestore();
    await app.restoreElsewhere();
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: FOUR, archived: 0 });
    expect(app.unsaved()).toBe(0);
  });
});
