/** The name a Device goes by in Sync: the first one, and the rule for a typed one. */

import { err, ok, type Result } from '../result';

export const DEVICE_NAME_MAX = 40;

export type DeviceNameFault = 'empty' | 'too-long';

/** The trimmed name, or why it cannot be one. Length counts whole characters. */
export function parseDeviceName(typed: string): Result<string, DeviceNameFault> {
  const name = typed.trim();
  if (name === '') return err('empty');
  return Array.from(name).length > DEVICE_NAME_MAX ? err('too-long') : ok(name);
}

type Mark = readonly [name: string, pattern: RegExp];

// The first match wins: most browsers also name Chrome or Safari, and iOS names "Mac OS X".
const BROWSERS: readonly Mark[] = [
  ['Edge', /\bEdg(?:e|A|iOS)?\//],
  ['Opera', /\b(?:OPR|OPT)\//],
  ['Samsung Internet', /\bSamsungBrowser\//],
  ['Firefox', /\b(?:Firefox|FxiOS)\//],
  ['Chrome', /\b(?:Chrome|CriOS)\//],
  ['Safari', /\bVersion\/.*\bSafari\//],
];

const SYSTEMS: readonly Mark[] = [
  ['iPhone', /\biPhone\b/],
  ['iPad', /\biPad\b/],
  ['Android', /\bAndroid\b/],
  ['Windows', /\bWindows\b/],
  ['ChromeOS', /\bCrOS\b/],
  ['Mac', /\bMacintosh\b/],
  ['Linux', /\bLinux\b/],
];

const markOf = (marks: readonly Mark[], userAgent: string): string | undefined =>
  marks.find(([, pattern]) => pattern.test(userAgent))?.[0];

/** "Chrome on Windows", or "This browser" when either half cannot be told. */
export function firstDeviceName(userAgent: string): string {
  const browser = markOf(BROWSERS, userAgent);
  const system = markOf(SYSTEMS, userAgent);
  return browser && system ? `${browser} on ${system}` : 'This browser';
}
