/** What the person reads when a deleted Transfer half no longer fits its Transfer (#700). */
import { entrySeed } from '@/db/testing';
import { buildDeleteBundle, type Entry, type EntryId, type MinorUnits, utcMillis } from '@/domain';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { itemRow, NOW, renderBin, transferTarget } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const [OUT, IN] = transferTarget('Chequing', 'Cash', 'chq', 'default').halves;
const as = (row: Entry, id: string, amount: number): Entry => ({
  ...row,
  id: id as EntryId,
  amount: amount as MinorUnits,
});

async function pressRestore(live: readonly Entry[]) {
  const lost = as(OUT, 'lost', 1200);
  const target = {
    type: 'transfer',
    halves: [lost],
    fromName: 'Chequing',
    toName: 'Cash',
  } as const;
  const app = renderBin(
    [],
    [
      ...entrySeed([lost]),
      ...deleteBundleStatements(buildDeleteBundle([target], utcMillis(NOW - 1000), 'a')),
      ...entrySeed([...live]),
    ],
  );
  await app.user.click(
    within(await itemRow('Chequing → Cash')).getByRole('button', { name: 'Restore' }),
  );
  return app;
}

it.each([
  ['one half that does not fit', [as(IN, 'live', 999)]],
  ['two halves that are right', [as(IN, 'live', 1200), as(OUT, 'live-2', 1200)]],
])('says why a half stays when its Transfer has %s', async (_name, live) => {
  await pressRestore(live);
  const answer = await screen.findByText(/restored|no longer match/i);
  expect(answer.textContent).not.toBe('Transfer restored');
  expect(screen.getByRole('dialog', { name: 'Cannot restore transfer' })).toBeVisible();
});
