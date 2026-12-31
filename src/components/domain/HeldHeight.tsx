import { useElementHeight } from '@/shared/hooks/use-element-width';
import { type ReactNode, useState } from 'react';

/**
 * Keeps the height of what it held while the next content loads, as blank space. Without it the
 * page shrinks to one screen during a read, and the browser moves it to the top.
 */
export function HeldHeight({
  loading,
  className,
  children,
}: {
  loading: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const height = useElementHeight(box);
  return (
    <div
      ref={setBox}
      className={className}
      style={loading && height !== null ? { minHeight: height } : undefined}
      aria-busy={loading}
    >
      {children}
    </div>
  );
}
