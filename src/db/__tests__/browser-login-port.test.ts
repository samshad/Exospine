// @vitest-environment jsdom
// The adapter's own boundary, so this one file imports past the `@/db` door.
import { browserLoginPort } from '@/db/session/login-port';
import { afterEach, describe, expect, it, vi } from 'vitest';

const CALLS = [
  { name: 'refresh' as const, path: '/auth/refresh' },
  { name: 'signOut' as const, path: '/auth/sign-out' },
];

function stubFetch(answer: () => Promise<Response>) {
  const fetchStub = vi.fn<typeof fetch>(answer);
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
}

/** What the one request asked for, however it was handed to `fetch`. */
function sent(fetchStub: ReturnType<typeof stubFetch>) {
  expect(fetchStub).toHaveBeenCalledTimes(1);
  const [input, init] = fetchStub.mock.calls[0] ?? [];
  if (input === undefined) throw new Error('nothing was sent');
  const request = input instanceof Request ? input : null;
  const address = request ? request.url : input instanceof URL ? input.href : (input as string);
  const url = new URL(address, window.location.origin);
  return {
    origin: url.origin,
    path: url.pathname,
    method: init?.method ?? request?.method,
    mode: init?.mode ?? request?.mode,
    signal: init?.signal ?? request?.signal ?? null,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(CALLS)('browserLoginPort $name', ({ name, path }) => {
  it(`POSTs to ${path} on this site, not in same-origin mode`, async () => {
    const fetchStub = stubFetch(() => Promise.resolve(new Response(null, { status: 204 })));

    await browserLoginPort()[name]();

    const request = sent(fetchStub);
    expect(request.origin).toBe(window.location.origin);
    expect(request.path).toBe(path);
    expect(request.method).toBe('POST');
    expect(request.mode).not.toBe('same-origin');
  });

  it('rejects on a network fault', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(browserLoginPort()[name]()).rejects.toThrow();
  });

  it('aborts its fetch after 15 seconds and not before', async () => {
    vi.useFakeTimers();
    // The platform's own timer is out of reach of fake timers, so it is rebuilt on `setTimeout`.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => {
        controller.abort();
      }, ms);
      return controller.signal;
    });
    const fetchStub = stubFetch(() => new Promise<Response>(() => undefined));

    void browserLoginPort()[name]();
    const { signal } = sent(fetchStub);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(signal?.aborted).toBe(true);
  });
});

describe('browserLoginPort answers', () => {
  it('hands over the status and the JSON body of a refresh', async () => {
    const body = { accessToken: 't', expiresIn: 3599, email: 'a@example.com', accountId: '1' };
    stubFetch(() => Promise.resolve(Response.json(body, { status: 200 })));

    await expect(browserLoginPort().refresh()).resolves.toEqual({ status: 200, body });
  });

  it.each([403, 500, 502])('hands over status %i', async (status) => {
    stubFetch(() => Promise.resolve(new Response(null, { status })));

    await expect(browserLoginPort().refresh()).resolves.toMatchObject({ status });
    await expect(browserLoginPort().signOut()).resolves.toMatchObject({ status });
  });

  it('does not reject on a 401', async () => {
    stubFetch(() => Promise.resolve(new Response(null, { status: 401 })));

    await expect(browserLoginPort().refresh()).resolves.toMatchObject({ status: 401 });
  });

  it('does not reject on a body it cannot read', async () => {
    stubFetch(() => Promise.resolve(new Response('<html>oops', { status: 200 })));

    await expect(browserLoginPort().refresh()).resolves.toMatchObject({ status: 200 });
  });

  it('hands over the 204 of a sign-out', async () => {
    stubFetch(() => Promise.resolve(new Response(null, { status: 204 })));

    await expect(browserLoginPort().signOut()).resolves.toMatchObject({ status: 204 });
  });
});

describe('browserLoginPort and the connection', () => {
  it('says what navigator.onLine says', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const port = browserLoginPort();

    expect(port.isOnline()).toBe(false);
    onLine.mockReturnValue(true);
    expect(port.isOnline()).toBe(true);
  });

  it('hears the window\'s "online" event until stopped', () => {
    const listener = vi.fn();
    const stop = browserLoginPort().onOnline(listener);

    window.dispatchEvent(new Event('online'));
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    window.dispatchEvent(new Event('online'));

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
