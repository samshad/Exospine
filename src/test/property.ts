/**
 * A small property runner. Tests only. The values come from a fixed seed, so every run is the
 * same and a failure can be played again.
 */
export interface Random {
  /** A whole number from `min` to `max`, both included. */
  int(min: number, max: number): number;
  pick<T>(values: readonly T[]): T;
  bool(): boolean;
  /** Up to `maxLen` printable ASCII signs. */
  asciiString(maxLen: number): string;
}

/** The mulberry32 generator: 32 random bits at each call. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function randomFrom(seed: number): Random {
  const bits = mulberry32(seed);
  // 53 bits, from two calls: 32 are too few to reach every amount up to the largest one.
  const fraction = () => ((bits() >>> 11) * 2 ** 32 + bits()) / 2 ** 53;
  const int = (min: number, max: number) => min + Math.floor(fraction() * (max - min + 1));
  return {
    int,
    pick<T>(values: readonly T[]): T {
      return values[int(0, values.length - 1)] as T;
    },
    bool: () => int(0, 1) === 1,
    asciiString: (maxLen) =>
      Array.from({ length: int(0, maxLen) }, () => String.fromCharCode(int(32, 126))).join(''),
  };
}

/** Runs `fn` `runs` times; the first failure is thrown again with the seed and the round (from 0). */
export function forAll(seed: number, runs: number, fn: (random: Random) => void): void {
  const random = randomFrom(seed);
  for (let round = 0; round < runs; round += 1) {
    try {
      fn(random);
    } catch (error) {
      const first = error instanceof Error ? error.message : String(error);
      throw new Error(`seed ${String(seed)}, round ${String(round)}: ${first}`, { cause: error });
    }
  }
}
