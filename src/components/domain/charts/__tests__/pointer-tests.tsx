import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, type Mock } from 'vitest';

/** What the pointers do on every chart. `setup` draws the chart `name` with a point `point` that is not lit. */
export function sharedPointerTests(setup: () => Mock, name: string, point: string | RegExp) {
  const chart = () => screen.getByRole('group', { name });
  const button = () => screen.getByRole('button', { name: point });
  const tap = () => userEvent.pointer({ keys: '[TouchA]', target: button() });

  it.each(['mouse', 'pen'])('lights the point under the %s and clears it on leaving', (type) => {
    const onActive = setup();
    fireEvent.pointerMove(button(), { pointerType: type });
    expect(onActive).toHaveBeenCalledTimes(1);
    expect(onActive).not.toHaveBeenCalledWith(null);
    fireEvent.pointerLeave(chart(), { pointerType: type });
    expect(onActive).toHaveBeenLastCalledWith(null);
  });

  it('keeps a tapped point when the finger leaves, also with the mouse events a browser adds', async () => {
    const onActive = setup();
    await tap();
    fireEvent.pointerLeave(chart(), { pointerType: 'touch' });
    fireEvent.mouseLeave(chart());
    expect(onActive).toHaveBeenCalled();
    expect(onActive).not.toHaveBeenCalledWith(null);
  });

  it('keeps a tapped point while the mouse only rests, until the mouse moves on the chart', async () => {
    const onActive = setup();
    fireEvent.pointerMove(chart(), { pointerType: 'mouse' });
    await tap();
    const calls = onActive.mock.calls.length;
    // The page scrolls: another point comes under the resting mouse, then the chart is gone from it.
    fireEvent.pointerEnter(button(), { pointerType: 'mouse' });
    fireEvent.mouseEnter(button());
    fireEvent.pointerLeave(chart(), { pointerType: 'mouse' });
    expect(onActive).toHaveBeenCalledTimes(calls);
    fireEvent.pointerMove(chart(), { pointerType: 'mouse' });
    fireEvent.pointerLeave(chart(), { pointerType: 'mouse' });
    expect(onActive).toHaveBeenLastCalledWith(null);
  });
}
