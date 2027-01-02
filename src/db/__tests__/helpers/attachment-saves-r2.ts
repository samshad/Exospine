/** Reads that stop working just as a write that names an Attachment lands (M5.5 QA3 R2). */
import { failReads } from '../../testing/fail-reads';
import type { Saves } from './attachment-saves';

/**
 * The next write that names `entry_attachments` lands, and every read after it whose SQL holds
 * `match` fails until `repair`. `failed` counts the failed reads of the Attachments.
 */
export function breakReadsFromWrite(app: Saves, match = 'entry_attachments') {
  const { client } = app.device.database;
  let restore: () => void = () => undefined;
  let failed = 0;
  app.device.disk.meanwhile(/entry_attachments/i, () => {
    restore = failReads(client, match, Number.MAX_SAFE_INTEGER);
    const broken = client.query.bind(client);
    client.query = (sql, params) => {
      if (sql.includes('entry_attachments')) failed += 1;
      return broken(sql, params);
    };
    return Promise.resolve();
  });
  return {
    failed: () => failed,
    repair: () => {
      restore();
    },
  };
}
