import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, Suspense, use } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { type SessionStore, useHeldSession } from '../hooks/use-held-session';

function makeStore() {
  const saved = new Map<string, string>();
  const store: SessionStore<string> = {
    read: (key) => (key === null ? 'fresh' : (saved.get(key) ?? 'fresh')),
    write: (key, value) => {
      saved.set(key, value);
    },
  };
  return { store, saved };
}

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

function setup(store: SessionStore<string>, initialKey: string | null, initialReadOnly = false) {
  return renderHook(
    (props: { key: string | null; readOnly: boolean }) => ({
      session: useHeldSession(store, props.key, props.readOnly),
      navigate: useNavigate(),
    }),
    { wrapper, initialProps: { key: initialKey, readOnly: initialReadOnly } },
  );
}

describe('useHeldSession', () => {
  it('reads the store on mount and writes a change under the key', () => {
    const { store, saved } = makeStore();
    saved.set('a', 'kept');
    const { result } = setup(store, 'a');
    expect(result.current.session.value).toBe('kept');
    act(() => {
      result.current.session.update(() => 'changed');
    });
    expect(result.current.session.value).toBe('changed');
    expect(saved.get('a')).toBe('changed');
  });

  it('carries the value to a new key when the page replaced its own address', () => {
    const { store, saved } = makeStore();
    const { result, rerender } = setup(store, 'a');
    act(() => {
      result.current.session.update(() => 'changed');
    });
    act(() => {
      void result.current.navigate('/next', { replace: true });
    });
    rerender({ key: 'b', readOnly: false });
    expect(result.current.session.value).toBe('changed');
    expect(saved.get('b')).toBe('changed');
  });

  it('reads what the new key saved after a push or pop', () => {
    const { store, saved } = makeStore();
    saved.set('b', 'other');
    const { result, rerender } = setup(store, 'a');
    act(() => {
      result.current.session.update(() => 'changed');
    });
    act(() => {
      void result.current.navigate('/next');
    });
    rerender({ key: 'b', readOnly: false });
    expect(result.current.session.value).toBe('other');
  });

  it('only reads, and ignores updates, while read-only', () => {
    const { store, saved } = makeStore();
    saved.set('a', 'kept');
    const { result } = setup(store, 'a', true);
    act(() => {
      result.current.session.update(() => 'changed');
    });
    expect(result.current.session.value).toBe('kept');
    expect(saved.get('a')).toBe('kept');
  });

  it('leaves the value be while an editor opens over the page and closes', () => {
    const { store, saved } = makeStore();
    const { result, rerender } = setup(store, 'a');
    act(() => {
      result.current.session.update(() => 'changed');
    });
    rerender({ key: 'a', readOnly: true });
    expect(result.current.session.value).toBe('changed');
    rerender({ key: 'a', readOnly: false });
    expect(result.current.session.value).toBe('changed');
    expect(saved.get('a')).toBe('changed');
  });

  it.each(['open', 'closed again'])(
    'keeps a late update of the page before, with an editor %s over the page',
    (editor) => {
      const { store, saved } = makeStore();
      const { result, rerender } = setup(store, 'a');
      const late = result.current.session.update;
      act(() => {
        void result.current.navigate('/next', { replace: true });
      });
      rerender({ key: 'b', readOnly: false });
      act(() => {
        result.current.session.update(() => 'edit');
      });
      act(() => {
        void result.current.navigate('/edit');
      });
      rerender({ key: 'b', readOnly: true });
      if (editor === 'closed again') {
        act(() => {
          void result.current.navigate(-1);
        });
        rerender({ key: 'b', readOnly: false });
      }
      act(() => {
        late((before) => `${before} + base`);
      });
      expect(result.current.session.value).toBe('edit + base');
      rerender({ key: 'b', readOnly: false });
      expect(saved.get('b')).toBe('edit + base');
    },
  );

  it('writes nothing under no key', () => {
    const { store, saved } = makeStore();
    const { result } = setup(store, null);
    act(() => {
      result.current.session.update(() => 'changed');
    });
    expect(saved.size).toBe(0);
  });
});

/** Part of the page that is not ready at the next address, so React draws that page but cannot show it yet. */
function SlowPart({ ready }: { ready: Promise<void> }) {
  if (useLocation().pathname === '/next') use(ready);
  return null;
}

function Page({ store, ready }: { store: SessionStore<string>; ready: Promise<void> }) {
  const { key, pathname } = useLocation();
  const navigate = useNavigate();
  const { value, update } = useHeldSession(store, key === 'default' ? null : key, false);
  return (
    <>
      <h1>{pathname}</h1>
      <output>{value}</output>
      <button
        onClick={() => {
          update((before) => `${before} + pressed`);
        }}
      >
        Press
      </button>
      <button onClick={() => void navigate('/next', { replace: true })}>Replace</button>
      <button onClick={() => void navigate('/next')}>Push</button>
      <Suspense>
        <SlowPart ready={ready} />
      </Suspense>
    </>
  );
}

/** Opens a page under `key`, moves it to its next address and presses before that one is shown. */
async function pressDuring(move: 'Replace' | 'Push', key: string, store: SessionStore<string>) {
  const user = userEvent.setup();
  let finish: (() => void) | null = null;
  const ready = new Promise<void>((resolve) => {
    finish = resolve;
  });
  render(
    <MemoryRouter initialEntries={[{ pathname: '/page', key }]}>
      <Page store={store} ready={ready} />
    </MemoryRouter>,
  );
  // Awaited in `act`: else React does not draw the part that was not ready again.
  await act(() => user.click(screen.getByRole('button', { name: move })));
  await act(() => user.click(screen.getByRole('button', { name: 'Press' })));
  expect(screen.getByRole('heading', { name: '/page' })).toBeVisible();
  const shownAtOnce = screen.getByRole('status').textContent;
  await act(async () => {
    finish?.();
    await ready;
  });
  await screen.findByRole('heading', { name: '/next' });
  return { shownAtOnce, shownAfter: screen.getByRole('status').textContent };
}

describe('useHeldSession, a press before the next address is shown', () => {
  it.each([
    { page: 'a fresh load', key: 'default' },
    { page: 'a page with its own key', key: 'a' },
  ])('keeps the press when $page replaces its address', async ({ key }) => {
    const shown = await pressDuring('Replace', key, makeStore().store);
    expect(shown).toEqual({ shownAtOnce: 'fresh + pressed', shownAfter: 'fresh + pressed' });
  });

  it('keeps the press under the page it was made on, never under the one pushed after it', async () => {
    const { store, saved } = makeStore();
    saved.set('a', 'mine');
    const shown = await pressDuring('Push', 'a', store);
    expect(shown).toEqual({ shownAtOnce: 'mine + pressed', shownAfter: 'fresh' });
    expect(saved.get('a')).toBe('mine + pressed');
  });
});
