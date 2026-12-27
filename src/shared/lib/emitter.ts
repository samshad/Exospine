/** A set of listeners: `subscribe` returns the way to unsubscribe, `emit` tells everyone. */
export interface Emitter<T = void> {
  subscribe: (listener: (value: T) => void) => () => void;
  emit: (value: T) => void;
}

export function createEmitter<T = void>(): Emitter<T> {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(value) {
      for (const listener of listeners) listener(value);
    },
  };
}
