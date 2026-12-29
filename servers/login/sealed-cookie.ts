/**
 * The two cookies and their sealing: AES-256-GCM with a new IV each time and the cookie's name as
 * additional data, so one cookie can never be read as the other.
 */

export interface CookieKind {
  name: string;
  /** Seconds. */
  maxAge: number;
  sameSite: 'Lax' | 'Strict';
}

/** State and PKCE verifier of a sign-in under way. Lax, so it survives the return from Google. */
export const LOGIN_COOKIE: CookieKind = {
  name: '__Host-exospine-login',
  maxAge: 300,
  sameSite: 'Lax',
};

/** Holds the refresh token. */
export const SESSION_COOKIE: CookieKind = {
  name: '__Host-exospine-session',
  maxAge: 400 * 24 * 60 * 60,
  sameSite: 'Strict',
};

const VERSION = 'v1.';
const IV_BYTES = 12;
const KEY_BYTES = 32;

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return fromBase64(text.replaceAll('-', '+').replaceAll('_', '/'));
}

export function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

/** `null` when the secret is not 32 bytes of base64. */
export async function importSessionKey(secret: string): Promise<CryptoKey | null> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(secret);
  } catch {
    return null;
  }
  if (bytes.length !== KEY_BYTES) return null;
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

function cipher(kind: CookieKind, iv: Uint8Array<ArrayBuffer>): AesGcmParams {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(kind.name) };
}

function cookieLine(kind: CookieKind, value: string, maxAge: number): string {
  return `${kind.name}=${value}; Path=/; Max-Age=${String(maxAge)}; HttpOnly; Secure; SameSite=${kind.sameSite}`;
}

export function clearedCookie(kind: CookieKind): string {
  return cookieLine(kind, '', 0);
}

/** The `Set-Cookie` line that keeps `content`, sealed. */
export async function sealedCookie(
  kind: CookieKind,
  content: string,
  key: CryptoKey,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(cipher(kind, iv), key, new TextEncoder().encode(content)),
  );
  return cookieLine(kind, VERSION + toBase64Url(new Uint8Array([...iv, ...sealed])), kind.maxAge);
}

function cookieValue(request: Request, name: string): string | null {
  for (const pair of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...rest] = pair.split('=');
    if (key?.trim() === name) return rest.join('=').trim();
  }
  return null;
}

/** The content of the request's cookie. Anything that does not open counts as no cookie. */
export async function openCookie(
  request: Request,
  kind: CookieKind,
  key: CryptoKey,
): Promise<string | null> {
  const value = cookieValue(request, kind.name);
  if (!value?.startsWith(VERSION)) return null;
  try {
    const bytes = fromBase64Url(value.slice(VERSION.length));
    const iv = bytes.slice(0, IV_BYTES);
    const opened = await crypto.subtle.decrypt(cipher(kind, iv), key, bytes.slice(IV_BYTES));
    return new TextDecoder().decode(opened);
  } catch {
    return null;
  }
}
