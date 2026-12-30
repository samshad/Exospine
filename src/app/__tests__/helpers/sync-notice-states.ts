/** Each Sync notice, brought about on the real Sync and the fake Drive. */
import type { MinorUnits } from '@/domain/money';
import { removedFileName } from '@/domain/sync/drive-files';

import { setDevicePreferenceStatement } from '../../../db/repositories/device-preferences-repository';
import { saveCurrency } from '../../../db/testing/currency-fixture';
import { FAKE_REFRESH_ANSWER } from '../../../db/testing/fake-login-port';
import { entryStatement, ownFileName, rewritten } from '../../../db/__tests__/helpers/sync-data';
import { type Device, OTHER_PERSON, type World } from '../../../db/__tests__/helpers/sync-devices';
import { tieId } from '../../../db/__tests__/helpers/sync-replace-rows';
import {
  joinChoice,
  removedElsewhere,
  restoredElsewhere,
} from '../../../db/__tests__/helpers/sync-scenarios';

const rent = () => ({ seed: [entryStatement('rent')] });
const named = (name: string) => setDevicePreferenceStatement('syncDeviceName', name);

/** `b` still has its data while `a` has erased Drive. */
export async function erased(world: World) {
  const a = await world.device(rent());
  const b = await world.device();
  await a.database.sync.eraseAll();
  await a.quiet();
  return { a, b };
}

export async function removed(world: World) {
  const a = await world.device(rent());
  const b = await world.device();
  world.drive.seed(removedFileName((await tieId(b)) ?? ''), '{}');
  return { a, b };
}

/** As `removed`, and `a` has a "milk" of 13.00 since, so that Start Again has something to write. */
export async function removedWithNews(world: World) {
  const { a, b } = await removed(world);
  const milk = { amount: 1300 as MinorUnits };
  await a.save('entry:milk', [entryStatement('milk', 1000, milk)]);
  await a.quiet();
  return { a, b };
}

/** `b`, tied to the first account, is signed in with another one. */
export async function wrongAccount(world: World) {
  const b = await world.device(rent());
  b.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON } });
  return { b };
}

export async function expired(world: World) {
  const b = await world.device(rent());
  b.login.answerRefresh({ status: 401 });
  return { b };
}

/** Drive holds a file of "Phone" written by an app with a later schema. */
export async function newerVersion(world: World) {
  const b = await world.device(rent());
  await seedNewerFile(world, b);
  return { b };
}

/** Puts that file beside the files of `b`. */
export async function seedNewerFile(world: World, b: Device) {
  const own = await ownFileName(b);
  const file = world.drive.files().find((one) => one.name === own);
  if (!file) throw new Error('no own file');
  const text = await rewritten(file.text, (data) => data);
  const envelope = JSON.parse(text) as { migrations: string[] };
  const later = { ...envelope, migrations: [...envelope.migrations, '0999-later'] };
  world.drive.seed('v1-device-other.json', JSON.stringify(later), {
    ...file.properties,
    deviceName: 'Phone',
  });
}

const addCurrency = (device: Device, id: string, exponent: number, at: number) =>
  saveCurrency(
    {
      transaction: async (statements) => {
        await device.save(
          `entry:${id}`,
          statements.map((one) => ({
            ...one,
            params: one.params?.map((value) => (value === 'cc-1' ? id : value)) ?? [],
          })),
        );
      },
    },
    'XYZ',
    exponent,
    at,
  );

/** XYZ has 3 decimals on "Kitchen phone" (`b`) and 2 on "Study laptop" (`a`). */
export async function currencyClash(world: World) {
  const a = await world.device({ seed: [entryStatement('rent'), named('Study laptop')] });
  const b = await world.device({ seed: [named('Kitchen phone')] });
  b.net.setOffline(true);
  await addCurrency(b, 'cc-b', 3, 5000);
  await b.quiet();
  await addCurrency(a, 'cc-a', 2, 6000);
  await a.quiet();
  b.net.setOffline(false);
  return { a, b };
}

/** "Study laptop" removed 21 of 22 Entries, which `b` still has. */
export async function braked(world: World) {
  return removedElsewhere(world, 22, 21, [named('Study laptop')]);
}

export { joinChoice, restoredElsewhere };

/** `b` answered Replace, which left the "Safety Backup saved." notice. */
export async function safetySaved(world: World) {
  const { a, b } = await joinChoice(world);
  const answer = await b.database.sync.replace();
  if (answer.kind !== 'done') throw new Error(`replace: ${answer.kind}`);
  await b.quiet();
  return { a, b };
}
