/** One request to Google: the token, the time limit and the names of the faults. Nothing is logged. */
import type { UtcMillis } from '@/domain/dates/instant';
import { err, ok } from '@/domain/result';
import { isRecord, isText } from '@/shared/lib/json-guards';

import { createTimeLimits } from '../session/time-limits';
import type { DriveAccount, DriveError, DriveResult, DriveToken } from './drive-port';

export const DRIVE_ORIGIN = 'https://www.googleapis.com';
export const DRIVE_FILES = `${DRIVE_ORIGIN}/drive/v3/files`;
export const DRIVE_UPLOAD = `${DRIVE_ORIGIN}/upload/drive/v3/files`;
export const JSON_TYPE = 'application/json';
export const JSON_HEADER = `${JSON_TYPE}; charset=UTF-8`;
export const FAILED = { fault: 'failed' } as const;

/** The longest wait for one answer, its body included. */
export const ANSWER_WAIT_MS = 60_000;

/** 403 reasons for a limit that passes with time. */
const BUSY_REASONS = ['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded'];

export interface DriveRequestDeps {
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly token: DriveToken;
  readonly account: DriveAccount;
  readonly now: () => UtcMillis;
}

export interface DriveRequest {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: BodyInit;
  /** Ends the request when the caller gives up. */
  readonly signal?: AbortSignal;
}

export interface DriveReply {
  readonly status: number;
  readonly headers: Headers;
  readonly text: string;
}

/**
 * One request with its token, for a call that cannot use `send`'s own way. It asks `mayStart`
 * with no await between that and sending, and answers 'refused' on a no; null is no answer.
 */
export type DriveExchange<R extends DriveReply> = (
  bearer: string,
  mayStart: () => boolean,
) => Promise<R | 'refused' | null>;

/** How every `fetch` to Drive is sent. */
export function requestInit(
  request: DriveRequest,
  bearer: string,
  signal: AbortSignal,
): RequestInit {
  return {
    method: request.method,
    headers: { ...request.headers, Authorization: `Bearer ${bearer}` },
    body: request.body ?? null,
    signal,
    cache: 'no-store',
    credentials: 'omit',
    // A redirect could lead away from Google's API host.
    redirect: 'error',
  };
}

/** The address, only when it is on Google's API host. */
export function driveAddress(address: string | null): string | null {
  if (address === null) return null;
  try {
    const url = new URL(address);
    return url.origin === DRIVE_ORIGIN ? url.href : null;
  } catch {
    return null;
  }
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
  const { fetch: fetchFrom, token, account, now } = deps;
  const limits = createTimeLimits();

  /** `refused`: the account is no longer the call's, so nothing was sent. */
  async function once(
    request: DriveRequest,
    bearer: string,
    mayStart: () => boolean,
  ): Promise<DriveReply | 'refused' | null> {
    const abort = new AbortController();
    const giveUp = () => {
      abort.abort();
    };
    request.signal?.addEventListener('abort', giveUp);
    const reply = await limits.within(ANSWER_WAIT_MS, async () => {
      // Looked at here, with no await before `fetch`: the account can change during any wait.
      if (!mayStart()) return 'refused';
      if (request.signal?.aborted) return null;
      const response = await fetchFrom(request.url, requestInit(request, bearer, abort.signal));
      const { status, headers } = response;
      return { status, headers, text: await response.text() };
    });
    request.signal?.removeEventListener('abort', giveUp);
    if (reply === null) abort.abort();
    return reply;
  }

  /** Any HTTP answer but a refused token, which is renewed once. */
  async function send<R extends DriveReply>(
    exchange: DriveExchange<R>,
    sameAccount: () => boolean,
  ): Promise<DriveResult<R>> {
    try {
      let bearer = await token();
      for (let attempt = 0; bearer !== null && attempt < 2; attempt += 1) {
        const reply = await exchange(bearer, sameAccount);
        if (reply === 'refused') break;
        if (reply === null) return err({ fault: 'offline' });
        if (reply.status !== 401) return ok(reply);
        bearer = attempt === 0 ? await token({ fresh: true }) : null;
      }
      return err({ fault: 'signed-out' });
    } catch {
      return err({ fault: 'failed' });
    }
  }

  /** What an answer that is not a success means. */
  function faultOf({ status, headers, text }: DriveReply): DriveError {
    const reasons = status === 403 ? reasonsOf(text) : [];
    if (reasons.includes('storageQuotaExceeded')) return { fault: 'full' };
    if (status === 404) return { fault: 'gone' };
    const busy = status === 429 || status >= 500 || reasons.some((r) => BUSY_REASONS.includes(r));
    if (!busy) return { fault: 'failed' };
    const wait = retryAfterMs(headers.get('Retry-After'), now());
    return wait === undefined ? { fault: 'busy' } : { fault: 'busy', retryAfterMs: wait };
  }

  return {
    /**
     * For one call of the port, made as it begins: all its requests go out for the account of that
     * moment, or not at all.
     */
    forCall() {
      const noted = account();
      const sameAccount = () => noted !== undefined && account() === noted;
      return {
        send: (request: DriveRequest) =>
          send((bearer, mayStart) => once(request, bearer, mayStart), sameAccount),
        sendWith: <R extends DriveReply>(exchange: DriveExchange<R>) => send(exchange, sameAccount),
        faultOf,
      };
    },
  };
}

export type DriveSender = ReturnType<ReturnType<typeof createDriveRequest>['forCall']>;

export const succeeded = (reply: DriveReply): boolean => reply.status >= 200 && reply.status < 300;
