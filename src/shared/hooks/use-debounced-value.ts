import { useCallback, useEffect, useState } from 'react';

/**
 * The value, delayed: it follows `value` once it has held still for `delayMs`. The first value is
 * immediate. `flush` takes the latest value now, without waiting.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): readonly [T, () => void] {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettled(() => value);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);
  const flush = useCallback(() => {
    setSettled(() => value);
  }, [value]);
  return [settled, flush] as const;
}
