import type { DbClient } from '../client/db-client';
import { deleteDevicePreferenceStatement } from '../repositories/device-preferences-repository';

const dropMark = (client: DbClient): Promise<void> =>
  client.transaction([deleteDevicePreferenceStatement('compactPending')]);

/** Right after a clear. The mark goes only once the VACUUM has finished. */
export async function compactAfterClear(client: DbClient): Promise<void> {
  try {
    await client.query('VACUUM');
    await dropMark(client);
  } catch {
    // The clear stands; the mark stays, so the next start tries once more.
  }
}

/** The one second try. The mark goes first, so that there is never a third. */
export async function retryCompact(client: DbClient): Promise<void> {
  try {
    await dropMark(client);
    await client.query('VACUUM');
  } catch {
    // The data is unchanged.
  }
}
