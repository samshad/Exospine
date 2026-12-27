import { SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { pressAt } from '@/test/press-at';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { askClear, askRestore } from './helpers/settings-confirms';

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

/** Counts the presses that reach the page: a stopped one never gets there. */
let reached = 0;
let listener: AbortController;
beforeEach(() => {
  reached = 0;
  listener = new AbortController();
  document.body.addEventListener('click', () => (reached += 1), { signal: listener.signal });
});
afterEach(() => {
  listener.abort();
});

function pressReaches(x: number, y: number): boolean {
  const before = reached;
  pressAt(document.body, x, y);
  return reached > before;
}

const GATE_READ = /FROM synced_settings WHERE key = /;
const confirms = [
  { what: 'Restore Backup', ask: askRestore, lateRead: GATE_READ },
  { what: 'Clear This Device', ask: askClear, lateRead: /FROM synced_settings WHERE key IN/ },
];

describe.each(confirms)('The stop of a second press after $what', ({ ask, lateRead }) => {
  it('ends, also when the app cannot be read again', async () => {
    const { save, control } = await ask();
    control.failReads = GATE_READ;
    pressAt(save, 100, 100);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText(/disk read failed/)).toBeInTheDocument();
    });

    expect(pressReaches(200, 200)).toBe(true);
    await wait(SECOND_PRESS_MS + 50);
    expect(pressReaches(100, 100)).toBe(true);
    expect(pressReaches(100, 100)).toBe(true);
  });

  it('does not start again on a later press when the last read is done', async () => {
    const { save, control } = await ask();
    let release = (): void => undefined;
    control.holdReads = {
      match: lateRead,
      until: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    pressAt(save, 100, 100);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await wait(SECOND_PRESS_MS + 50);

    expect(pressReaches(200, 200)).toBe(true);
    release();
    await wait(100);
    expect(pressReaches(200, 200)).toBe(true);
  });
});
