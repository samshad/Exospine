/** The access token: read from the login server's answer and held in memory only. */
import { deviceNow } from '@/shared/lib/device-clock';
import { isCount, isRecord, isText } from '@/shared/lib/json-guards';
import type { RefreshAnswer } from '@/shared/lib/login-contract';

/** A token is given up this long before Google ends it. */
const TOKEN_MARGIN_MS = 60_000;

/** The body of a 200 answer, or null when it cannot be read. */
export function readRefreshAnswer(value: unknown): RefreshAnswer | null {
  if (!isRecord(value)) return null;
  const { accessToken, expiresIn, email, accountId } = value;
  if (!isText(accessToken) || !isText(email) || !isText(accountId)) return null;
  if (!isCount(expiresIn) || !Number.isFinite(expiresIn)) return null;
  return { accessToken, expiresIn, email, accountId };
}

export function createHeldToken() {
  let held: { value: string; from: number; until: number } | null = null;
  return {
    hold(value: string, expiresIn: number): void {
      const from = deviceNow();
      held = { value, from, until: from + expiresIn * 1000 - TOKEN_MARGIN_MS };
    },
    drop(): void {
      held = null;
    },
    /** Null once it is spent, and when the clock went back behind the refresh. */
    value(): string | null {
      const now = deviceNow();
      return held !== null && now >= held.from && now < held.until ? held.value : null;
    },
  };
}
