import type { ComponentProps } from 'react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from 'cn';

const OFF = 'aria-disabled:cursor-default aria-disabled:opacity-50';
/** While off, the pointer changes nothing: each variant keeps its look at rest. */
const OFF_HOVER = {
  default: 'aria-disabled:hover:bg-primary',
  destructive: 'aria-disabled:hover:bg-destructive dark:aria-disabled:hover:bg-destructive/60',
  outline:
    'aria-disabled:hover:bg-background aria-disabled:hover:text-inherit dark:aria-disabled:hover:bg-input/30',
  ghost:
    'aria-disabled:hover:bg-transparent aria-disabled:hover:text-inherit dark:aria-disabled:hover:bg-transparent',
};

interface SteadyButtonProps extends Omit<ComponentProps<typeof Button>, 'variant' | 'onClick'> {
  variant: keyof typeof OFF_HOVER;
  /** Off, but still in the Tab order: a press does nothing. */
  off: boolean;
  onClick: () => void;
}

/**
 * A button that keeps the keyboard focus while it is off. A browser takes the focus off a
 * `disabled` button, and then nobody can give it back.
 */
export function SteadyButton({ variant, off, onClick, className, ...props }: SteadyButtonProps) {
  return (
    <Button
      type="button"
      {...props}
      variant={variant}
      className={cn(OFF, OFF_HOVER[variant], className)}
      aria-disabled={off ? true : undefined}
      onClick={off ? undefined : onClick}
    />
  );
}

/**
 * A button that is off while its own press is worked on, for example a Delete that first reads
 * whether it may: it keeps the focus, so a dialog that opens then can give it back. Turned off by
 * anything else, such as a save, it is really `disabled`.
 *
 * A page can turn it off a moment after the press (a write says late that it runs), so a press
 * counts until it was worked on or the focus moved away.
 */
export function OwnPressButton({
  disabled,
  off = false,
  onClick,
  onBlur,
  ...props
}: Omit<SteadyButtonProps, 'off'> & {
  disabled: boolean;
  /** Off for another reason too, as `SteadyButton`'s: it stays in the Tab order. */
  off?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  const [wasDisabled, setWasDisabled] = useState(disabled);
  if (disabled !== wasDisabled) {
    setWasDisabled(disabled);
    if (!disabled) setPressed(false);
  }
  return (
    <SteadyButton
      {...props}
      off={off || (disabled && pressed)}
      disabled={disabled && !pressed}
      onClick={() => {
        setPressed(true);
        onClick();
      }}
      onBlur={(event) => {
        onBlur?.(event);
        if (!disabled) setPressed(false);
      }}
    />
  );
}
