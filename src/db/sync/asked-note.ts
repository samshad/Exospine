/**
 * That this Device, which never joined, was asked "Combine or Replace", and by which account. Kept
 * in `sync_state`, local: after a Reload the question is gone from memory, and a Drive whose Device
 * files have gone would then take this Device's data by itself. Every tie deletes it.
 */
import type { AccountTie } from '@/domain/sync/account-tie';
import type { EpochMarker } from '@/domain/sync/epoch';

import { getSyncState, setSyncStateStatement } from '../repositories/sync-state-repository';
import type { SyncRun } from './sync-run';

export interface AskedNote {
  readonly accountId: string;
  /** The marker's `erasedEpoch` when asked: a higher one means an erase since. */
  readonly erasedEpoch: number;
}

/** Where this start keeps it too, so that a failed write does not lose it. */
export interface AskedHolder {
  asked: AskedNote | null;
}

/** A value that cannot be read counts as not asked. */
function readAskedNote(text: string | null): AskedNote | null {
  try {
    const raw: unknown = JSON.parse(text ?? 'null');
    if (typeof raw !== 'object' || raw === null) return null;
    const accountId: unknown = Reflect.get(raw, 'accountId');
    const erasedEpoch: unknown = Reflect.get(raw, 'erasedEpoch');
    if (typeof accountId !== 'string' || typeof erasedEpoch !== 'number') return null;
    return { accountId, erasedEpoch };
  } catch {
    return null;
  }
}

export async function noteAsked(
  run: SyncRun,
  holder: AskedHolder,
  account: AccountTie | null,
  { erasedEpoch }: EpochMarker,
): Promise<void> {
  if (account === null) return;
  holder.asked = { accountId: account.accountId, erasedEpoch };
  const text = JSON.stringify(holder.asked);
  // Only a change is written, or every run would write.
  if ((await getSyncState(run.client, 'asked')) === text) return;
  await run.write([setSyncStateStatement('asked', text)]);
}

/** Whether this account asked, with no erase since. */
export async function wasAsked(
  run: SyncRun,
  holder: AskedHolder,
  account: AccountTie | null,
  { erasedEpoch }: EpochMarker,
): Promise<boolean> {
  const covers = (note: AskedNote | null): boolean =>
    note !== null && note.accountId === account?.accountId && erasedEpoch <= note.erasedEpoch;
  return covers(holder.asked) || covers(readAskedNote(await getSyncState(run.client, 'asked')));
}
