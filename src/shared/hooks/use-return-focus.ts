import { useCallback, useRef } from 'react';

import { captureOpener, focusBack, type Opener } from '@/shared/lib/focus-opener';

/**
 * A dialog or sheet gives the focus back by itself. This is for a caller that chooses the moment or
 * another place: call `remember()` in the click that opens it, and pass `onCloseAutoFocus` to the
 * content. It leaves the event alone when the opener is gone.
 */
export function useReturnFocus() {
  const opener = useRef<Opener | null>(null);
  const remember = useCallback(() => {
    opener.current = captureOpener();
  }, []);
  const onCloseAutoFocus = useCallback((event: Event) => {
    if (focusBack(opener.current, { orNeighbour: false }) !== undefined) event.preventDefault();
  }, []);
  return { remember, onCloseAutoFocus };
}
