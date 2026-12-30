/** Plan §11 B8: as in `sync-question-press`, pressed on the way from `/settings` to Reports. */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { pressedOnItsWay } from './helpers/sync-question-press';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

describe('§11 B8 one press of "Answer" opens the box', () => {
  it('pressed on /settings right after the Reports link, while that page is on its way', async () => {
    await pressedOnItsWay(world, '/settings');
  });
});
