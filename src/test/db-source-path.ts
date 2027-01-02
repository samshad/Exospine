const FROM_TESTS = '../';

/** The path in the repo of a source file that a test in `src/db/__tests__/` found as `../<path>`. */
export function dbSourcePath(found: string): string {
  if (!found.startsWith(FROM_TESTS)) throw new Error(`Not a path from src/db/__tests__/: ${found}`);
  return `src/db/${found.slice(FROM_TESTS.length)}`;
}
