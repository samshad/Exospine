import { describe, expect, it } from 'vitest';

/**
 * Stamp rule (docs/ARCHITECTURE.md): a write that changes a row moves its
 * `updated_at` forward with `MAX(<now>, <stored> + 1)`, so a fast clock on
 * another Device can never make the change look older than the stored row.
 */
const sources = import.meta.glob<string>('../repositories/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const ASSIGNMENT = /updated_at\s*=(?!\s*MAX\()/g;

function offenders(): string[] {
  return Object.entries(sources).flatMap(([path, text]) =>
    [...text.matchAll(ASSIGNMENT)].map((match) => {
      const line = text.slice(0, match.index).split('\n').length;
      return `${path.replace('../', 'src/db/')}:${String(line)}`;
    }),
  );
}

describe('updated_at stamp rule', () => {
  it('finds repository files to scan', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(0);
  });

  it('stamps every updated_at assignment with MAX(..., updated_at + 1)', () => {
    expect(offenders()).toEqual([]);
  });
});
