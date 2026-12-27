import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { browserKeyValueStore, type KeyValueStore } from '../save/ports';
import { createMemoryStorage } from '../testing/memory-storage';

const PART = 'entries-filter:k1';

/** Every listener a watch adds, so none outlives its test. */
const added: (() => void)[] = [];

function trackListeners() {
  for (const target of [window, document] as const) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject) => {
        add(type, listener);
        added.push(() => {
          target.removeEventListener(type, listener);
        });
      },
    );
  }
}

/** A page load: the module state starts over, as after a reload. */
async function loadPage() {
  vi.resetModules();
  return {
    ...(await import('../snapshot/device-cleared')),
    ...(await import('@/shared/lib/history-session')),
  };
}

type Page = Awaited<ReturnType<typeof loadPage>>;

/** True when a mounted page can still store its part, i.e. it is not sealed. */
function canWrite(page: Page): boolean {
  const store = page.historySession({
    prefix: 'reports-tax:',
    isValue: (value: unknown): value is string => typeof value === 'string',
    empty: '',
    isEmpty: (value) => value === '',
  });
  store.write('probe', 'words');
  return store.read('probe') === 'words';
}

/** What another tab's clear leaves behind for this one. */
function clearElsewhere(mark: string) {
  window.localStorage.setItem('exospine.clearedMark', mark);
}

const EVENTS = {
  storage: () => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'exospine.clearedMark' }));
  },
  pageshow: () => {
    window.dispatchEvent(new Event('pageshow'));
  },
  visibilitychange: () => {
    document.dispatchEvent(new Event('visibilitychange'));
  },
};

function allEvents() {
  for (const send of Object.values(EVENTS)) send();
}

function showAs(state: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
}

function blockSessionStorage() {
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new Error('blocked');
  });
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  trackListeners();
  showAs('visible');
});

afterEach(() => {
  for (const remove of added.splice(0)) remove();
  vi.restoreAllMocks();
});

describe('watchDeviceCleared at start', () => {
  it('empties the parts for a mark this tab never saw, with no reload', async () => {
    clearElsewhere('m2');
    window.sessionStorage.setItem('exospine.clearSeen', 'm1');
    window.sessionStorage.setItem(PART, 'therapist');
    const page = await loadPage();
    const reload = vi.fn();

    page.watchDeviceCleared(browserKeyValueStore(), reload);

    expect(window.sessionStorage.getItem(PART)).toBeNull();
    expect(window.sessionStorage.getItem('exospine.clearSeen')).toBe('m2');
    expect(canWrite(page)).toBe(true);
    allEvents();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['the mark was already seen', 'm1'],
    ['the device was never cleared', null],
  ])('keeps the parts when %s', async (_name, mark) => {
    if (mark !== null) {
      clearElsewhere(mark);
      window.sessionStorage.setItem('exospine.clearSeen', mark);
    }
    window.sessionStorage.setItem(PART, 'salary');
    const page = await loadPage();
    const reload = vi.fn();

    page.watchDeviceCleared(browserKeyValueStore(), reload);
    allEvents();

    expect(window.sessionStorage.getItem(PART)).toBe('salary');
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('watchDeviceCleared while the tab is open', () => {
  it.each(['storage', 'pageshow', 'visibilitychange'] as const)(
    'wipes, seals and reloads once on %s after a clear elsewhere',
    async (event) => {
      showAs('visible');
      const page = await loadPage();
      const reload = vi.fn();
      page.watchDeviceCleared(browserKeyValueStore(), reload);
      window.sessionStorage.setItem(PART, 'therapist');

      clearElsewhere('m1');
      EVENTS[event]();

      expect(window.sessionStorage.getItem(PART)).toBeNull();
      expect(window.sessionStorage.getItem('exospine.clearSeen')).toBe('m1');
      expect(canWrite(page)).toBe(false);
      expect(reload).toHaveBeenCalledTimes(1);
      allEvents();
      expect(reload).toHaveBeenCalledTimes(1);
    },
  );

  it('waits while the tab is hidden, and for another key', async () => {
    showAs('hidden');
    const page = await loadPage();
    const reload = vi.fn();
    page.watchDeviceCleared(browserKeyValueStore(), reload);
    window.sessionStorage.setItem(PART, 'therapist');

    clearElsewhere('m1');
    EVENTS.visibilitychange();
    window.dispatchEvent(new StorageEvent('storage', { key: 'exospine.other' }));

    expect(window.sessionStorage.getItem(PART)).toBe('therapist');
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload for ever when session storage is blocked', async () => {
    showAs('visible');
    blockSessionStorage();
    const page = await loadPage();
    const reload = vi.fn();
    page.watchDeviceCleared(browserKeyValueStore(), reload);

    clearElsewhere('m1');
    allEvents();
    allEvents();
    expect(reload).toHaveBeenCalledTimes(1);

    // The page the reload loads finds the mark at start and stays.
    const next = await loadPage();
    const again = vi.fn();
    next.watchDeviceCleared(browserKeyValueStore(), again);
    allEvents();
    expect(again).not.toHaveBeenCalled();
  });
});

describe('announceDeviceCleared', () => {
  it('empties this tab, marks the Device and leaves this tab be', async () => {
    showAs('visible');
    const page = await loadPage();
    const reload = vi.fn();
    page.watchDeviceCleared(browserKeyValueStore(), reload);
    window.sessionStorage.setItem(PART, 'therapist');

    page.announceDeviceCleared(browserKeyValueStore());

    expect(window.sessionStorage.getItem(PART)).toBeNull();
    const mark = window.localStorage.getItem('exospine.clearedMark');
    expect(mark).not.toBeNull();
    expect(window.sessionStorage.getItem('exospine.clearSeen')).toBe(mark);
    allEvents();
    expect(reload).not.toHaveBeenCalled();
    expect(canWrite(page)).toBe(true);
  });

  it.each([
    ['full, so an older mark stays', { 'exospine.clearedMark': 'old' }],
    ['blocked, so nothing can be read', {}],
  ])('empties this tab and never reloads it when local storage is %s', async (_name, held) => {
    showAs('visible');
    const storage: KeyValueStore = { ...createMemoryStorage(held), set: () => undefined };
    const page = await loadPage();
    const reload = vi.fn();
    page.watchDeviceCleared(storage, reload);
    window.sessionStorage.setItem(PART, 'therapist');

    page.announceDeviceCleared(storage);
    expect(window.sessionStorage.getItem(PART)).toBeNull();

    window.sessionStorage.setItem(PART, 'salary');
    allEvents();
    expect(window.sessionStorage.getItem(PART)).toBe('salary');
    expect(reload).not.toHaveBeenCalled();
  });
});
