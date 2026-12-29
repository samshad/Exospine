/** Waits with a limit. `endAll` gives up on every wait still open and clears its timer. */
export function createTimeLimits() {
  const open = new Set<() => void>();
  return {
    /** The answer of `work`, or null when it fails or does not come within `ms`. */
    within<T>(ms: number, work: () => Promise<T>): Promise<T | null> {
      return new Promise((resolve) => {
        const end = (value: T | null) => {
          clearTimeout(timer);
          open.delete(giveUp);
          resolve(value);
        };
        const giveUp = () => {
          end(null);
        };
        const timer = setTimeout(giveUp, ms);
        open.add(giveUp);
        void Promise.resolve().then(work).then(end, giveUp);
      });
    },
    endAll(): void {
      for (const giveUp of open) giveUp();
    },
  };
}
