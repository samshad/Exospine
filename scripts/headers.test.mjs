// Guards public/_headers, the headers Cloudflare sends with every file. Run with `node --test scripts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const lines = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .filter((line) => line.trim() !== '' && !line.trim().startsWith('#'));
const paths = lines.filter((line) => !/^\s/.test(line));
const headers = new Map(
  lines
    .filter((line) => /^\s/.test(line))
    .map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
    }),
);
const policy = new Map(
  (headers.get('content-security-policy') ?? '').split(';').map((part) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources.join(' ')];
  }),
);

describe('public/_headers', () => {
  it('has one rule, for every address', () => {
    assert.deepEqual(paths, ['/*']);
  });

  it('never isolates the app from other origins: that breaks the Google sign-in popup', () => {
    const isolating = [...headers.keys()].filter((name) => name.startsWith('cross-origin-'));
    assert.deepEqual(isolating, []);
  });

  it('runs and calls only what Exospine itself serves, and lets no site frame it', () => {
    assert.equal(policy.get('default-src'), "'none'");
    assert.equal(
      policy.get('script-src'),
      "'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com",
    );
    // Build plan §12, B10: Drive is the one other server the app calls.
    assert.equal(policy.get('connect-src'), "'self' https://www.googleapis.com");
    assert.equal(policy.get('frame-ancestors'), "'none'");
    assert.equal(headers.get('x-frame-options'), 'DENY');
  });

  it('allows nothing else to load, send or be guessed', () => {
    assert.equal(policy.get('img-src'), "'self'");
    assert.equal(policy.get('form-action'), "'none'");
    assert.equal(policy.get('worker-src'), "'self'");
    assert.equal(policy.get('base-uri'), "'none'");
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
  });

  // The checks above name what matters; this one also stops what they cannot see, such as a directive given twice.
  it('is the agreed text, line by line', () => {
    assert.deepEqual(lines, [
      '/*',
      "  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com; worker-src 'self'; connect-src 'self' https://www.googleapis.com; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      '  X-Frame-Options: DENY',
      '  X-Content-Type-Options: nosniff',
      '  Referrer-Policy: no-referrer',
      '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    ]);
  });
});
