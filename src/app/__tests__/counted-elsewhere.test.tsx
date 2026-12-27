/** #702: no false question and no second row when another tab, a newer count or the clock moves on. */
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  counted,
  type CountedApp,
  fakeToday,
  keepButton,
  openCountedApp,
  row,
  TODAY_NOON,
  words,
} from './helpers/counted-app';

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

const WAS = '$2,340.17 CAD';
const NOW = '$2,290.17 CAD';
const BOTH = ['Keep balance', 'Use new balance'] as const;
type Answer = (typeof BOTH)[number];

async function spend(app: CountedApp, id: string) {
  await app.meanwhile(row(id, 'chq', -5000, '2026-12-20'));
}

async function ask() {
  const app = await openCountedApp('/accounts/chq', counted('chq', 'Chequing'));
  await spend(app, 'late');
  await app.lookAgain();
  await app.strip(words('Chequing', WAS, NOW));
  return app;
}

/** What the other tab stores for its answer, in one batch: the watch, and the row of "Keep". */
async function answerElsewhere(app: CountedApp, answer: Answer) {
  const keeps = answer === 'Keep balance';
  await app.meanwhile([
    ...(keeps ? row('tab2-keep', 'chq', 5000, '2026-12-25', true) : []),
    {
      sql: "UPDATE device_preferences SET value = json_set(value, '$.chq', json(?)) WHERE key = 'countedBalances'",
      params: [JSON.stringify([keeps ? 'tab2-keep' : 'chq-fix', '2026-12-25', 220000])],
    },
  ]);
}

/** Nothing is shown that says a save failed or that a balance was kept. */
function expectQuiet() {
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText(/^Balance corrected/)).toBeNull();
}

const rowsOf = (answer: Answer) => (answer === 'Keep balance' ? 1 : 0);

it.each(BOTH)(
  'another tab answered "%s": the strip goes when this one looks again',
  async (one) => {
    const app = await ask();
    await answerElsewhere(app, one);
    await app.lookAgain();
    await app.noStrip();
    expect(await app.written()).toHaveLength(rowsOf(one));
    expectQuiet();
  },
);

it.each(BOTH.flatMap((first) => BOTH.map((second) => [first, second] as const)))(
  'another tab answered "%s", then "%s" here: the strip goes, no second row',
  async (first, second) => {
    const app = await ask();
    await answerElsewhere(app, first);
    const before = await app.stored();
    await app.user.click(screen.getByRole('button', { name: second }));
    await app.noStrip();
    await app.settle();
    expect(await app.written()).toHaveLength(rowsOf(first));
    expect(await app.stored()).toEqual(before);
    expectQuiet();
  },
);

it.each(BOTH)('"%s" that waits until after a newer count: nothing of it lands', async (answer) => {
  const app = await ask();
  app.refuse();
  await app.user.click(screen.getByRole('button', { name: answer }));
  await app.settle();
  expect(keepButton()).toBeDisabled();
  await app.meanwhile(row('newer-fix', 'chq', -29017, '2026-12-26', true));
  await app.mend();
  await app.noStrip();
  expect(await app.written()).toEqual([]);
  expectQuiet();
  // The newer count is the one watched now.
  await spend(app, 'later');
  await app.lookAgain();
  await app.strip(words('Chequing', '$2,000.00 CAD', '$1,950.00 CAD', 'Dec 26, 2026'));
});

/** The clock now says `time`, and the person comes back to the tab, which reads the clock again. */
async function clockSays(app: CountedApp, time: Date) {
  vi.setSystemTime(time);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  await app.settle();
}

it('the clock set back over the counted day and on again: no question of its own', async () => {
  const app = await ask();
  await clockSays(app, new Date('2026-12-24T15:00:00Z'));
  await app.noStrip();
  await waitFor(async () => {
    expect(await app.stored()).toEqual([{ value: '{}' }]);
  });
  await clockSays(app, TODAY_NOON);
  await waitFor(async () => {
    expect((await app.stored())[0]?.value).toContain('chq-fix');
  });
  await app.noStrip();
  expect(await app.written()).toEqual([]);
  await spend(app, 'later');
  await app.lookAgain();
  await app.strip(words('Chequing', NOW, '$2,240.17 CAD'));
});
