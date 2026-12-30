/** How a fake keeps back its answers. Tests only. */
export function createHolds<K>() {
  const held = new Map<K, Promise<void>>();
  return {
    /** Resolves when the calls of `key` made now may go on. */
    wait: (key: K): Promise<void> | undefined => held.get(key),
    /** Keeps back the calls of `key` made from now on, until the returned function runs. */
    hold: (key: K): (() => void) => {
      let release: () => void = () => undefined;
      held.set(
        key,
        new Promise((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        held.delete(key);
        release();
      };
    },
  };
}
