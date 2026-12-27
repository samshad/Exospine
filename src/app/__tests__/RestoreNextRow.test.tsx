import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { buildDeleteBundle, utcMillis } from '@/domain';
import { SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { pressAt } from '@/test/press-at';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, lunch, NOW } from './helpers/bin-app';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

type Name = 'Restore' | 'Restore all';
/** The list on the page, not the item or the group that a restore reads. */
const LIST = /FROM recently_deleted ORDER BY/;
const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
const buttons = (name: Name) => screen.queryAllByRole('button', { name });
const first = (name: Name) => {
  const [button] = buttons(name);
  if (button === undefined) throw new Error(`no "${name}"`);
  return button;
};
/** Waits until `count` buttons are left and looks often, so the next press comes at once. */
const left = (name: Name, count: number) =>
  waitFor(
    () => {
      expect(buttons(name)).toHaveLength(count);
    },
    { interval: 5, timeout: 3000 },
  );

/** Three delete actions: of one Entry each for "Restore", of two each for "Restore all". */
async function openBin(name: Name) {
  const titles = name === 'Restore' ? ['1'] : ['1', '2'];
  const groups = ['a', 'b', 'c'].map((group) => titles.map((title) => lunch(group + title)));
  const app = controlledStart([
    ...ONBOARDED,
    ...entrySeed(groups.flat()),
    ...groups.flatMap((entries, index) => {
      const at = utcMillis(NOW - 1000 - index);
      return deleteBundleStatements(
        buildDeleteBundle(entries.map(entryTarget), at, `g${String(index)}`),
      );
    }),
  ]);
  renderApp({ path: '/settings/recently-deleted', start: app.start });
  await left(name, 3);
  await wait(100);
  return app;
}

/** Enter on a focused button, stamped as a browser does; a key that is stopped presses nothing. */
function enterOn(button: HTMLElement) {
  button.focus();
  for (const type of ['keydown', 'keyup']) {
    const event = new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true });
    Object.defineProperty(event, 'timeStamp', { value: performance.now() });
    if (fireEvent(button, event) && type === 'keydown') {
      act(() => {
        button.click();
      });
    }
  }
}

describe.each<Name>(['Restore', 'Restore all'])('A second press on "%s"', (name) => {
  it('does not restore what moved up under it', async () => {
    await openBin(name);
    pressAt(first(name), 100, 100);
    await left(name, 2);
    pressAt(first(name), 100, 100, 2);
    await wait(200);
    expect(buttons(name)).toHaveLength(2);
  });

  it('does not when the list is read again slowly', async () => {
    const { control } = await openBin(name);
    control.holdReads = {
      match: LIST,
      until: new Promise((done) => setTimeout(done, SECOND_PRESS_MS + 200)),
    };
    pressAt(first(name), 100, 100);
    await wait(180);
    expect(buttons(name)).toHaveLength(3);
    pressAt(first(name), 100, 100, 2);
    await left(name, 2);
    pressAt(first(name), 100, 100);
    await wait(200);
    expect(buttons(name)).toHaveLength(2);
  });

  it('works at the same place a little later', async () => {
    await openBin(name);
    pressAt(first(name), 100, 100);
    await left(name, 2);
    await waitFor(() => {
      expect(first(name)).toBeEnabled();
    });
    await wait(SECOND_PRESS_MS + 100);
    pressAt(first(name), 100, 100);
    await left(name, 1);
  });

  it('works at once on one further away', async () => {
    await openBin(name);
    pressAt(first(name), 100, 100);
    await left(name, 2);
    await waitFor(() => {
      expect(first(name)).toBeEnabled();
    });
    pressAt(first(name), 100, 130);
    await left(name, 1);
  });

  it('tries again at once after a restore that failed', async () => {
    const { control } = await openBin(name);
    control.failReads = /FROM recently_deleted WHERE (id|group_id) =/;
    pressAt(first(name), 100, 100);
    expect(await screen.findByText(/disk read failed/)).toBeVisible();
    control.failReads = null;
    pressAt(first(name), 100, 100);
    await left(name, 2);
  });

  it('does nothing as a quick second Enter', async () => {
    await openBin(name);
    enterOn(first(name));
    await left(name, 2);
    enterOn(first(name));
    await wait(200);
    expect(buttons(name)).toHaveLength(2);
  });
});

it('A second press on "Restore" does nothing after the first found its item gone', async () => {
  const { write } = await openBin('Restore');
  await write([{ sql: "DELETE FROM recently_deleted WHERE title = 'Lunch a1'" }]);
  pressAt(first('Restore'), 100, 100);
  await left('Restore', 2);
  pressAt(first('Restore'), 100, 100, 2);
  await wait(200);
  expect(buttons('Restore')).toHaveLength(2);
});
