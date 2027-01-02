/** Where one file or folder in Drive is, and whether it is in the trash. */
import { err, ok } from '@/domain/result';
import { isFlag, isRecord } from '@/shared/lib/json-guards';

import type { DriveResult } from './drive-port';
import { DRIVE_FILES, type DriveSender, FAILED, readJson, succeeded } from './drive-request';

export const fileAddress = (id: string) => `${DRIVE_FILES}/${encodeURIComponent(id)}`;

/** `trashed` also counts a trashed parent. */
export async function fileState(
  drive: DriveSender,
  id: string,
): Promise<DriveResult<'there' | 'trashed'>> {
  const sent = await drive.send({ method: 'GET', url: `${fileAddress(id)}?fields=trashed` });
  if (!sent.ok) return sent;
  if (!succeeded(sent.value)) return err(drive.faultOf(sent.value));
  const body = readJson(sent.value.text);
  if (!isRecord(body) || !isFlag(body.trashed)) return err(FAILED);
  return ok(body.trashed ? 'trashed' : 'there');
}
