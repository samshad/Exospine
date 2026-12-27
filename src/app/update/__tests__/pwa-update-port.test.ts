import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPwaUpdatePort, UPDATE_CHECK_MS } from '../pwa-update-port';

interface RegisterOptions {
  onNeedReload: () => void;
  onNeedRefresh: () => void;
  onRegisteredSW: (url: string, registration: ServiceWorkerRegistration) => void;
}

const register = vi.hoisted(() => ({ registerSW: vi.fn() }));
vi.mock('virtual:pwa-register', () => register);

let options: RegisterOptions;
let updateSW: ReturnType<typeof vi.fn<(reload?: boolean) => Promise<void>>>;
let reload: ReturnType<typeof vi.fn<() => void>>;
let update: ReturnType<typeof vi.fn<() => Promise<void>>>;
let visibilityHandlers: EventListener[] = [];

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
}

function returnToTab(): void {
  setVisibility('visible');
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T09:00:00Z'));
  updateSW = vi.fn<(reload?: boolean) => Promise<void>>().mockResolvedValue(undefined);
  reload = vi.fn<() => void>();
  vi.stubGlobal('location', { reload });
  update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  register.registerSW.mockImplementation((given: RegisterOptions) => {
    options = given;
    return updateSW;
  });
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, opts) => {
    if (type === 'visibilitychange') visibilityHandlers.push(listener as EventListener);
    add(type, listener, opts);
  });
  setVisibility('hidden');
});

afterEach(() => {
  for (const handler of visibilityHandlers)
    document.removeEventListener('visibilitychange', handler);
  visibilityHandlers = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function start(): ReturnType<typeof createPwaUpdatePort> {
  const port = createPwaUpdatePort();
  options.onRegisteredSW('/sw.js', { update } as unknown as ServiceWorkerRegistration);
  return port;
}

describe('createPwaUpdatePort update checks', () => {
  it('checks on load: registers the service worker at once', () => {
    start();
    expect(register.registerSW).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }));
    expect(update).not.toHaveBeenCalled();
  });

  it('checks again when the tab becomes visible after more than an hour', () => {
    start();
    vi.setSystemTime(Date.now() + (UPDATE_CHECK_MS + 1));
    returnToTab();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('does not check twice within the hour', () => {
    start();
    returnToTab();
    expect(update).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + (UPDATE_CHECK_MS + 1));
    returnToTab();
    vi.setSystemTime(Date.now() + (UPDATE_CHECK_MS - 1000));
    returnToTab();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('does not check while the tab is hidden', () => {
    start();
    vi.setSystemTime(Date.now() + (UPDATE_CHECK_MS + 1));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(update).not.toHaveBeenCalled();
  });

  it('stays silent when a check fails, as when offline', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const failed = Promise.reject(new Error('offline'));
    const handled = vi.spyOn(failed, 'then');
    update.mockReturnValue(failed);
    const port = start();
    const heard = vi.fn();
    port.subscribe(heard);
    vi.setSystemTime(Date.now() + (UPDATE_CHECK_MS + 1));
    expect(() => {
      returnToTab();
    }).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 10));
    process.off('unhandledRejection', unhandled);
    expect(update).toHaveBeenCalledTimes(1);
    expect(handled).toHaveBeenCalledWith(undefined, expect.any(Function));
    expect(unhandled).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
    expect(port.isReady()).toBe(false);
    for (const spy of logged) expect(spy).not.toHaveBeenCalled();
  });
});

describe('createPwaUpdatePort reload', () => {
  it('does not reload a tab when another tab took the update', () => {
    start();
    options.onNeedReload();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads the tab whose Reload was chosen, once the new version takes over', () => {
    const port = start();
    port.apply();
    expect(updateSW).toHaveBeenCalledWith(true);
    options.onNeedReload();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads at once on Reload when another tab already took the update', () => {
    const port = start();
    options.onNeedReload();
    port.apply();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(updateSW).not.toHaveBeenCalled();
  });
});
