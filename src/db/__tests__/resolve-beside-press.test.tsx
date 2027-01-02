/**
 * Mark paid and Skip held back by an edit or by the late link of a photo (QA facts R2-1, 1 and 10):
 * the press throws, the bill waits, and the next press pays it once. A late link of this tab waits
 * for the press, so the one that comes between is another tab's: its row and the newer stamp.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { links, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import { pause, stored, withNeighbour } from './helpers/attachment-saves-s5';
import { storedAttachment } from './helpers/attachments';
import {
  changed,
  inputOf,
  line,
  openPress,
  pressed,
  pressHeld,
} from './helpers/resolve-beside-press';
import { createWorld } from './helpers/sync-devices';
import { eid } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const NEXT = (amount: number) => line('e1_n1', 'scheduled', amount, '2027-01-05');

const PRESSES = [
  { press: 'Mark paid', action: 'pay', status: 'posted', date: '2026-12-10' },
  { press: 'Skip', action: 'skip', status: 'skipped', date: '2026-12-05' },
] as const;

const COMES = [
  {
    what: 'an edit to 50.00',
    amount: 5000,
    linked: [NEIGHBOUR_LINK],
    statements: () => [changed('e1', 'amount = 5000')],
  },
  {
    what: 'the late link of a photo',
    amount: 4500,
    linked: ['e1 bill.png', NEIGHBOUR_LINK],
    statements: () => [
      storedAttachment({ id: 'at-late', entryId: eid('e1'), fileName: 'bill.png' }),
      changed('e1', 'title = title'),
    ],
  },
];

describe.each(PRESSES)('$press of the bill of 45.00', ({ action, status, date }) => {
  it.each(COMES)(
    'held back by $what: it throws, the bill waits, and one more press pays once',
    async ({ amount, linked, statements }) => {
      const setup = await openPress(world);
      const { app } = setup;
      const input = await inputOf(app, action);

      const first = await pressHeld(setup, input, (elsewhere) => elsewhere(...statements()));

      expect(first.error).toBeInstanceOf(Error);
      expect(first.answer).toBeUndefined();
      await pause();
      // The press wrote once, and no second time.
      expect(first.writes()).toBe(1);
      expect(await stored(app)).toEqual(
        withNeighbour(line('e1', 'scheduled', amount, '2026-12-05')),
      );
      expect(await links(app.device)).toEqual(linked);
      expect(app.unsaved()).toBe(0);

      const second = await pressed(setup, await inputOf(app, action));

      expect(second.error).toBeNull();
      expect(second.answer?.undo).toHaveLength(1);
      expect(await stored(app)).toEqual(
        withNeighbour(line('e1', status, amount, date), NEXT(amount)),
      );
      expect(await links(app.device)).toEqual(linked);
    },
    20_000,
  );

  it('with nothing between (twin): one write, and the answer has neither new key', async () => {
    const setup = await openPress(world);
    const { app } = setup;
    const input = await inputOf(app, action);

    const { answer, error, writes } = await pressHeld(setup, input, () => Promise.resolve(), []);

    expect(error).toBeNull();
    expect(answer?.undo).toHaveLength(1);
    expect(answer?.settled).toEqual([]);
    expect(Object.keys(answer ?? {})).not.toContain('heldBack');
    expect(Object.keys(answer ?? {})).not.toContain('unchecked');
    expect(writes()).toBe(1);
    expect(await stored(app)).toEqual(withNeighbour(line('e1', status, 4500, date), NEXT(4500)));
  });
});
