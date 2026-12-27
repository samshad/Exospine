import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pressPart } from '@/test/press-at';

import {
  guardEveryPress,
  guardSecondPress,
  SECOND_PRESS_MS,
  spendHeldKeys,
  watchPresses,
} from '../second-press';

let stopWatching: () => void;
beforeEach(() => {
  stopWatching = watchPresses(window);
});
afterEach(() => {
  stopWatching();
});

interface Press {
  repeat?: boolean;
  /** Milliseconds from now. */
  later?: number;
}

/** Whether the key event reaches the page. */
function goesThrough(
  type: 'keydown' | 'keyup',
  key: string,
  { repeat = false, later = 0 }: Press = {},
) {
  const event = new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true });
  // jsdom stamps events with the date, a browser with the page's clock.
  Object.defineProperty(event, 'timeStamp', { value: performance.now() + later });
  return document.body.dispatchEvent(event);
}

describe.each(['Enter', ' '])('the key "%s"', (key) => {
  it('presses nothing while it is held after a dialog closed, until it is let go', () => {
    expect(goesThrough('keydown', key)).toBe(true);
    spendHeldKeys();
    expect(goesThrough('keydown', key, { repeat: true })).toBe(false);
    expect(goesThrough('keydown', key, { repeat: true, later: SECOND_PRESS_MS * 3 })).toBe(false);
    expect(goesThrough('keyup', key)).toBe(false);
    expect(goesThrough('keydown', key)).toBe(true);
  });

  it('works at the first new press when its key-up was lost', () => {
    goesThrough('keydown', key);
    spendHeldKeys();
    expect(goesThrough('keydown', key, { repeat: false })).toBe(true);
    expect(goesThrough('keyup', key)).toBe(true);
  });

  it('presses nothing anew right after a finished write', () => {
    goesThrough('keydown', key);
    guardSecondPress();
    spendHeldKeys();
    expect(goesThrough('keydown', key, { repeat: false })).toBe(false);
    expect(goesThrough('keyup', key)).toBe(false);
    expect(goesThrough('keydown', key, { repeat: false, later: SECOND_PRESS_MS + 50 })).toBe(true);
  });
});

describe('after a dialog closed by itself', () => {
  const PARTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
  const part = (type: string, x = 300) => pressPart(document.body, type, x, 300);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stops a press in every place, and lets it through after the short while', () => {
    PARTS.forEach((type) => part(type, 100));
    guardEveryPress();
    for (const x of [100, 300]) {
      expect(PARTS.map((type) => part(type, x))).toEqual(PARTS.map(() => false));
    }
    vi.advanceTimersByTime(SECOND_PRESS_MS);
    expect(PARTS.map((type) => part(type))).toEqual(PARTS.map(() => true));
  });

  it('stops the rest of a press that began before, however long it lasts', () => {
    expect([part('pointerdown'), part('mousedown')]).toEqual([true, true]);
    guardEveryPress();
    vi.advanceTimersByTime(SECOND_PRESS_MS * 3);
    expect([part('pointerup'), part('mouseup'), part('click')]).toEqual([false, false, false]);
    expect(PARTS.map((type) => part(type))).toEqual(PARTS.map(() => true));
  });

  it('presses nothing with a new Enter, but writes a space into a field', () => {
    const field = document.body.appendChild(document.createElement('input'));
    guardEveryPress();
    expect(goesThrough('keydown', 'Enter')).toBe(false);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    Object.defineProperty(space, 'timeStamp', { value: performance.now() });
    expect(field.dispatchEvent(space)).toBe(true);
    field.remove();
  });
});
