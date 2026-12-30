/** One request to Google: the token, the time limit and the names of the faults. Nothing is logged. */
import type { UtcMillis } from '@/domain/dates/instant';
import { err, ok } from '@/domain/result';
import { isRecord, isText } from '@/shared/lib/json-guards';

import { createTimeLimits } from '../session/time-limits';
import type { DriveError, DriveResult, DriveToken } from './drive-port';

export const DRIVE_ORIGIN = 'https://www.googleapis.com';

/** The longest wait for one answer, its body included. */
const ANSWER_WAIT_MS = 60_000;

/** 403 reasons for a limit that passes with time. */
const BUSY_REASONS = ['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded'];

export interface DriveRequestDeps {
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly token: DriveToken;
  readonly now: () => UtcMillis;
}

export interface DriveRequest {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: BodyInit;
}

export interface DriveReply {
  readonly status: number;
  readonly headers: Headers;
  readonly text: string;
}

/** The parsed JSON of an answer, or null when it is none. */
export function readJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return null;
  }
}

function reasonsOf(text: string): readonly string[] {
  const body = readJson(text);
  const error = isRecord(body) ? body.error : null;
  const errors: unknown = isRecord(error) ? error.errors : null;
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((one: unknown) =>
    isRecord(one) && isText(one.reason) ? [one.reason] : [],
  );
}

/** `Retry-After` is a number of seconds or an HTTP date. */
function retryAfterMs(value: string | null, now: UtcMillis): number | undefined {
  if (value === null) return undefined;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export function createDriveRequest(deps: DriveRequestDeps) {
  // Taken off `deps`: the browser's `fetch` refuses to run as a method of another object.
  const { fetch: fetchFrom, token, now } = deps;
  const limits = createTimeLimits();

  async function once(request: DriveRequest, bearer: string): Promise<DriveReply | null> {
    const abort = new AbortController();
    const reply = await limits.within(ANSWER_WAIT_MS, async () => {
      const response = await fetchFrom(request.url, {
        method: request.method,
        headers: { ...request.headers, Authorization: `Bearer ${bearer}` },
        body: request.body ?? null,
        signal: abort.signal,
        cache: 'no-store',
        credentials: 'omit',
        // A redirect could lead away from Google's API host.
        redirect: 'error',
      });
      const { status, headers } = response;
      return { status, headers, text: await response.text() };
    });
    if (reply === null) abort.abort();
    return reply;
  }

  return {
    /** Any HTTP answer but a refused token, which is renewed once. */
    async send(request: DriveRequest): Promise<DriveResult<DriveReply>> {
      try {
        let bearer = await token();
        for (let attempt = 0; bearer !== null && attempt < 2; attempt += 1) {
          const reply = await once(request, bearer);
          if (reply === null) return err({ fault: 'offline' });
          if (reply.status !== 401) return ok(reply);
          bearer = attempt === 0 ? await token({ fresh: true }) : null;
        }
        return err({ fault: 'signed-out' });
      } catch {
        return err({ fault: 'failed' });
      }
    },
    /** What an answer that is not a success means. */
    faultOf({ status, headers, text }: DriveReply): DriveError {
      const reasons = status === 403 ? reasonsOf(text) : [];
      if (reasons.includes('storageQuotaExceeded')) return { fault: 'full' };
      if (status === 404) return { fault: 'gone' };
      const busy = status === 429 || status >= 500 || reasons.some((r) => BUSY_REASONS.includes(r));
      if (!busy) return { fault: 'failed' };
      const wait = retryAfterMs(headers.get('Retry-After'), now());
      return wait === undefined ? { fault: 'busy' } : { fault: 'busy', retryAfterMs: wait };
    },
  };
}

export type DriveSender = ReturnType<typeof createDriveRequest>;

export const succeeded = (reply: DriveReply): boolean => reply.status >= 200 && reply.status < 300;
