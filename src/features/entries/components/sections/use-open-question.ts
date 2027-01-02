import { useEffect, useRef } from 'react';

import { openQuestion } from '@/shared/lib/open-question';

/** Registers a dialog with Back navigation while open without resubscribing on render. */
export function useOpenQuestion(open: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    return openQuestion(() => {
      onCloseRef.current();
    });
  }, [open]);
}
