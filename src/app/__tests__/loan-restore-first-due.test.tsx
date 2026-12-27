/** What a person is told when the write of a Restore refuses the First due date (#690). */
import type { Statement } from '@/db';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { archived, openArchived } from './helpers/archived-loan-edit';
import { loanSet } from './helpers/loan-edit-app';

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

/** Another tab moves the Start date past today, the date the dialog offers. */
const startsLater: Statement[] = [
  loanSet("name = 'Car loan'"),
  {
    sql: `UPDATE entries SET occurred_on = '2026-12-20', updated_at = updated_at + 1
      WHERE loan_id = 'l1' AND kind = 'loan-principal'`,
  },
];
const NOT_RESTORED = "Couldn't restore Car loan. Nothing was changed.";

async function openDialog() {
  const app = await openArchived(archived(4));
  await app.go('/plan/loans/l1');
  await app.user.click(await screen.findByRole('button', { name: 'Restore' }));
  await app.settle();
  const ask = within(await screen.findByRole('dialog', { name: 'Turn the plan back on?' }));
  const press = async (name: string) => {
    await app.user.click(ask.getByRole('button', { name }));
    await app.settle();
  };
  return { ...app, press };
}

describe('a Restore whose Start date moved past the first due date meanwhile', () => {
  it('is refused at the press: still archived, nothing new, and it is told', async () => {
    const app = await openDialog();
    await app.meanwhile(startsLater);
    await app.press('Turn plan back on');
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4 });
    expect(app.said()).toEqual([NOT_RESTORED]);
    expect(app.unsaved()).toBe(0);
  });

  it('is refused later too, when the Restore had to wait', async () => {
    const app = await openDialog();
    app.refuse();
    await app.press('Turn plan back on');
    await app.meanwhile(startsLater);
    await app.mend();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4 });
    expect(app.said()).toEqual([NOT_RESTORED]);
    expect(app.unsaved()).toBe(0);
  });

  it('is not refused without the plan', async () => {
    const app = await openDialog();
    await app.meanwhile(startsLater);
    await app.press('Restore without plan');
    expect(await app.stored()).toMatchObject({ waits: [], archived: 0, remembered: null });
  });
});
