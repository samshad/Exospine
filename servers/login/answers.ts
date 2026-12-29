/** Sent with every answer of the login server. */
const STANDARD_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
} as const;

export interface AnswerParts {
  /** `Set-Cookie` lines. */
  cookies?: string[];
  headers?: Record<string, string>;
  body?: string;
}

export function answer(status: number, parts: AnswerParts = {}): Response {
  const headers = new Headers({ ...STANDARD_HEADERS, ...parts.headers });
  for (const cookie of parts.cookies ?? []) headers.append('Set-Cookie', cookie);
  return new Response(parts.body ?? null, { status, headers });
}

export function redirect(location: string, cookies: string[] = []): Response {
  return answer(302, { cookies, headers: { Location: location } });
}
