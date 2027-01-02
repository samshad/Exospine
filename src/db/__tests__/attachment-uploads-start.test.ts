// @vitest-environment node
/** Plan §5: a picked file reaches Drive. */
import { afterEach, expect, it } from 'vitest';

import { createWorld } from './helpers/sync-devices';
import { picked, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

it('a picked file goes up once and is done', async () => {
  const { device, drive } = await uploadDevice(world);
  const [upload] = storeOf(device).add([picked('a.png')]);

  await untilListed(device, ['a.png done']);

  expect(upload).toBeDefined();
  expect(drive.files().map(({ name, size, rowId }) => ({ name, size, rowId }))).toEqual([
    { name: 'a.png', size: 8, rowId: upload?.id },
  ]);
});
