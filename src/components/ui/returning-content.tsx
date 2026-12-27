import { type ComponentProps, createContext, use, useCallback, useState } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';

import { useSpendKeysOnClose } from '@/shared/hooks/use-second-press-guard';
import { captureOpener, focusBack, keepOpener, type Opener } from '@/shared/lib/focus-opener';

const OpenerContext = createContext<Opener | null>(null);

/**
 * The root of a dialog or sheet: takes what has the focus in the render that opens it. Radix draws
 * the content a step later, when a dialog that this one replaces is already gone.
 */
export function ReturningRoot(props: ComponentProps<typeof DialogPrimitive.Root>) {
  const open = props.open === true;
  const [opener, setOpener] = useState(() => (open ? captureOpener() : null));
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(captureOpener());
  }
  useSpendKeysOnClose(props.open);
  return (
    <OpenerContext value={opener}>
      <DialogPrimitive.Root {...props} />
    </OpenerContext>
  );
}

/**
 * The content of a dialog or sheet. Radix gives the focus back only to a trigger; this gives it back
 * to whatever had it, unless the caller's `onCloseAutoFocus` did (`preventDefault`) or it moved on.
 */
export function ReturningContent({
  onCloseAutoFocus,
  ref,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
  const opener = use(OpenerContext);
  const keep = useCallback(
    (node: HTMLDivElement | null) => {
      if (node !== null) keepOpener(node, opener);
      if (typeof ref === 'function') return ref(node);
      if (ref) ref.current = node;
      return undefined;
    },
    [opener, ref],
  );
  return (
    <DialogPrimitive.Content
      {...props}
      ref={keep}
      onCloseAutoFocus={(event) => {
        onCloseAutoFocus?.(event);
        if (event.defaultPrevented || opener === null) return;
        event.preventDefault();
        // Radix sends this from a timer: the page can be gone, and the global `document` with it.
        const { activeElement, body } = opener.element.ownerDocument;
        if ((activeElement ?? body) === body) focusBack(opener);
      }}
    />
  );
}
