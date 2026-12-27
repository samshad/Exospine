import { describe, expect, it, vi } from 'vitest';

import { createMemoryStorage } from '../testing/memory-storage';

function watched(view: { onChange: (listener: (key: string) => void) => () => void }) {
  const heard = vi.fn<(key: string) => void>();
  view.onChange(heard);
  return heard;
}

describe('the local storage stand-in', () => {
  it('keeps one set of values for all views', () => {
    const first = createMemoryStorage({ a: '1' });
    const second = first.otherTab();

    expect(second.get('a')).toBe('1');
    second.set('a', '2');
    expect(first.get('a')).toBe('2');
    first.remove('a');
    expect(second.get('a')).toBeNull();
  });

  it('tells every other view about a set and a remove, and never the one that wrote', () => {
    const first = createMemoryStorage();
    const second = first.otherTab();
    const third = second.otherTab();
    const [one, two, three] = [watched(first), watched(second), watched(third)];

    first.set('a', '1');
    expect(one).not.toHaveBeenCalled();
    expect(two.mock.calls).toEqual([['a']]);
    expect(three.mock.calls).toEqual([['a']]);

    third.remove('a');
    expect(one.mock.calls).toEqual([['a']]);
    expect(two.mock.calls).toEqual([['a'], ['a']]);
    expect(three.mock.calls).toEqual([['a']]);
  });

  it('tells nobody when nothing changes', () => {
    const first = createMemoryStorage({ a: '1' });
    const heard = watched(first.otherTab());

    first.set('a', '1');
    first.remove('b');

    expect(heard).not.toHaveBeenCalled();
  });

  it('stops telling a listener that left', () => {
    const first = createMemoryStorage();
    const heard = vi.fn<(key: string) => void>();
    first.otherTab().onChange(heard)();

    first.set('a', '1');

    expect(heard).not.toHaveBeenCalled();
  });
});
