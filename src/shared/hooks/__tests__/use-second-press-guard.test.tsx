import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { pressAt, pressPart } from '@/test/press-at';

import { type EditorRunClose, useEditorSession } from '../use-editor-session';
import { useSecondPressGuard } from '../use-second-press-guard';

vi.mock('react-router', () => ({
  useBlocker: () => ({ state: 'unblocked', proceed: vi.fn(), reset: vi.fn() }),
}));

let settle: { ok: () => void; fail: () => void };
const behind = vi.fn();
const write = () =>
  new Promise<void>((resolve, reject) => {
    settle = {
      ok: resolve,
      fail: () => {
        reject(new Error('no'));
      },
    };
  });

function Page({ close }: { close: EditorRunClose }) {
  useSecondPressGuard();
  const session = useEditorSession(vi.fn(), false);
  const save = () => {
    session.run(write, vi.fn(), vi.fn(), { close });
  };
  return (
    <>
      <input aria-label="Name" onKeyDown={save} />
      <button onClick={save}>Save</button>
      <button onClick={behind}>Behind</button>
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const end = async (how: 'ok' | 'fail') => {
  await act(async () => {
    settle[how]();
    await Promise.resolve();
  });
};
const saveAt = async (x: number, y: number, close: EditorRunClose = 'after') => {
  render(<Page close={close} />);
  pressAt(button('Save'), x, y);
  await end('ok');
};

beforeEach(() => {
  vi.clearAllMocks();
});

it('stops a press within 24 px of the saving press, and lets one at 25 px through', async () => {
  await saveAt(100, 100);
  pressAt(button('Behind'), 124, 100);
  expect(behind).toHaveBeenCalledTimes(0);
  pressAt(button('Behind'), 125, 100);
  expect(behind).toHaveBeenCalledTimes(1);
});

it('stops the second press when the dialog closes before the write', () => {
  render(<Page close="before" />);
  pressAt(button('Save'), 100, 100);
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(0);
});

it('lets the next press through after a failed save', async () => {
  render(<Page close="after" />);
  pressAt(button('Save'), 100, 100);
  await end('fail');
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(1);
});

it('lets the next press through after a save that keeps the dialog open', async () => {
  await saveAt(100, 100, 'stay-open');
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(1);
});

it('counts the 500 ms from the close of a slow save, at the place of the last press', async () => {
  render(<Page close="after" />);
  pressAt(button('Save'), 100, 100);
  await wait(700);
  pressAt(button('Behind'), 300, 300);
  expect(behind).toHaveBeenCalledTimes(1);
  await end('ok');
  pressAt(button('Behind'), 300, 300);
  expect(behind).toHaveBeenCalledTimes(1);
  await wait(520);
  pressAt(button('Behind'), 300, 300);
  expect(behind).toHaveBeenCalledTimes(2);
});

it('stops the second press on the saving spot after a save of 700 ms', async () => {
  render(<Page close="after" />);
  pressAt(button('Save'), 100, 100);
  await wait(700);
  await end('ok');
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(0);
});

it('stops nothing after a save by a key', async () => {
  render(<Page close="after" />);
  pressAt(button('Behind'), 100, 100);
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });
  await end('ok');
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(2);
});

it('stops nothing after a save by a click with no place, as assistive technology sends', async () => {
  render(<Page close="after" />);
  pressAt(button('Behind'), 100, 100);
  pressPart(button('Save'), 'click', 0, 0, 0);
  await end('ok');
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(2);
});

it('stops all of a slow tap that starts inside the 500 ms and ends after them', async () => {
  await saveAt(100, 100);
  expect(pressPart(button('Behind'), 'pointerdown', 100, 100)).toBe(false);
  await wait(520);
  for (const type of ['pointerup', 'mousedown', 'mouseup', 'click']) {
    expect(pressPart(button('Behind'), type, 100, 100)).toBe(false);
  }
  expect(behind).toHaveBeenCalledTimes(0);
});

it('lets the next press through once a stopped one was cancelled by a scroll', async () => {
  await saveAt(100, 100);
  pressPart(button('Behind'), 'pointerdown', 100, 100);
  pressPart(button('Behind'), 'pointercancel', 100, 100);
  await wait(520);
  pressAt(button('Behind'), 100, 100);
  expect(behind).toHaveBeenCalledTimes(1);
});
