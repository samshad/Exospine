import type { RefusedSaves } from '@/db';
import { useEffect, useRef } from 'react';

import { useRefusedText } from './use-refused-text';

// The focus stays in the field, so a reason below the fold would not be seen (#700). An effect, not
// a ref callback: the dialog gives the focus back in an effect cleanup, which scrolls to the field.
function Reason({ text }: { text: string }) {
  const reason = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    reason.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <p ref={reason} className="break-words">
      {text}
    </p>
  );
}

/** The lasting message of one of `keys`, said again in the form whose save it was. */
export function RefusedNote({
  keys,
  saves,
}: Pick<RefusedSaves, 'saves'> & { keys: readonly string[] }) {
  const latest = saves.findLast(({ key }) => keys.includes(key));
  const text = useRefusedText();
  if (latest === undefined || text === null) return null;
  // Keyed, so that a refusal which takes the place of another one is brought into view too.
  return <Reason key={latest.id} text={text(latest.refusal)} />;
}
