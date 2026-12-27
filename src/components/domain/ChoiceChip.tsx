import type { ReactNode } from 'react';

import { Button } from '../ui/button';

/** One toggle chip of a chip row: filled while pressed, outlined otherwise. */
export function ChoiceChip({
  pressed,
  onPick,
  disabled,
  children,
}: {
  pressed: boolean;
  onPick: () => void;
  disabled?: boolean | undefined;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      className="h-auto min-h-8 max-w-full text-left wrap-anywhere whitespace-normal"
      disabled={disabled}
      variant={pressed ? 'default' : 'outline'}
      aria-pressed={pressed}
      onClick={onPick}
    >
      {children}
    </Button>
  );
}
