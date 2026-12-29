import { inspect } from 'node:util';
import { vi } from 'vitest';

const METHODS = [
  'assert',
  'count',
  'countReset',
  'debug',
  'dir',
  'dirxml',
  'error',
  'group',
  'groupCollapsed',
  'info',
  'log',
  'table',
  'time',
  'timeEnd',
  'timeLog',
  'trace',
  'warn',
] as const;

/** Every line written to the console from now on. Vitest restores the spies after the test. */
export function captureConsole(): unknown[][] {
  const lines: unknown[][] = [];
  for (const method of METHODS) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args);
    });
  }
  return lines;
}

export function textOf(lines: unknown[][]): string {
  return lines
    .map((args) => args.map((arg) => inspect(arg, { depth: 20, showHidden: true })).join(' '))
    .join('\n');
}

const holdsError = (value: unknown, depth = 0): boolean =>
  value instanceof Error ||
  (depth < 5 &&
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).some((inner) => holdsError(inner, depth + 1)));

/** What the lines must not hold: an Error object, a web address, or any of the given values. */
export function leaksIn(lines: unknown[][], privateValues: string[]): string[] {
  const text = textOf(lines);
  const leaks = privateValues.filter((value) => value !== '' && text.includes(value));
  if (lines.flat().some((arg) => holdsError(arg))) leaks.push('an Error object');
  if (/https?:\/\//.test(text)) leaks.push('an address');
  return leaks;
}
