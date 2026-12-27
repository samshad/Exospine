import type * as React from 'react';
import type { Dialog as DialogPrimitive } from 'radix-ui';

type InteractOutside = NonNullable<
  React.ComponentProps<typeof DialogPrimitive.Content>['onInteractOutside']
>;

/** The toast too: one that faded out under the finger has left its toaster. */
const TOASTS = '[data-sonner-toaster], [data-sonner-toast]';

/** A toast (e.g. a delete's Undo) is not "outside": a press on it must not close a dialog or sheet. */
export function keepOpenOnToastPress(onInteractOutside?: InteractOutside): InteractOutside {
  return (event) => {
    if (event.target instanceof Element && event.target.closest(TOASTS)) {
      event.preventDefault();
    }
    onInteractOutside?.(event);
  };
}
