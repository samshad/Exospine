/** Cancel of a box opened from the bar gives the focus back to what opened it. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { action, openBar } from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';

const original = globalThis.ResizeObserver;
beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  globalThis.ResizeObserver = original;
  vi.useRealTimers();
});

/** The Selection bar gets too narrow for its buttons, so they move into "More". */
function narrowBar() {
  globalThis.ResizeObserver = class {
    private readonly report: ResizeObserverCallback;
    constructor(report: ResizeObserverCallback) {
      this.report = report;
    }
    observe(element: Element) {
      const width = element.getAttribute('role') === 'toolbar' ? 150 : 200;
      this.report([{ target: element, contentRect: { width } } as ResizeObserverEntry], this);
    }
    unobserve() {
      /* none */
    }
    disconnect() {
      /* none */
    }
  };
}

/** Ticks two and presses; where the button stays on the bar, while the second is being read. */
async function openBox(name: 'Category' | 'Account' | 'Book' | 'Copy', press: 'bar' | 'More') {
  const app = await openBar(name);
  await app.tick('Rent');
  await app.settle();
  const held = name === 'Copy' ? null : app.hold();
  await app.tick('Gym');
  const { button } = action(name);
  if (press === 'More') {
    await app.press('More');
    await app.user.click(await screen.findByRole('menuitem', { name: button }));
  } else {
    await app.press(button);
  }
  held?.release();
  const dialog = await screen.findByRole('dialog');
  await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await app.settle();
  return app;
}

describe.each(['Category', 'Account', 'Book', 'Copy'] as const)('the %s box, cancelled', (name) => {
  it('leaves the focus on its button', async () => {
    const app = await openBox(name, 'bar');
    expect(screen.getByRole('button', { name: action(name).button })).toHaveFocus();
    expect(await app.seen()).toEqual([]);
  });

  it('opened from "More" leaves the focus on "More"', async () => {
    narrowBar();
    const app = await openBox(name, 'More');
    expect(screen.getByRole('button', { name: 'More' })).toHaveFocus();
    expect(await app.seen()).toEqual([]);
  });
});
