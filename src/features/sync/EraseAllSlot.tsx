import { Button } from '@/components/ui/button';
import { CardContent } from '@/components/ui/card';
import { useHeldHistory } from '@/shared/hooks/use-discard-blocker';

import { EraseAllDialog } from './components/EraseAllDialog';
import { useEraseAll } from './hooks/use-erase-all';
import { useCheckSignIn } from './hooks/use-sign-in';
import { ERASE_ALL_HINT, ERASE_ALL_TEXT } from './model/erase-all-texts';

export interface EraseAllSlotProps {
  readonly onResetBookScope: () => void;
}

/**
 * Mounted only with the box: Back does not leave the page while it erases (the one blocker of the
 * page), and the sign-in is asked about again, so that a connection that is back counts.
 */
function WhileOpen({ busy }: { readonly busy: () => boolean }) {
  useHeldHistory(busy);
  useCheckSignIn();
  return null;
}

/** The Erase All Data row of the Danger zone, with its box. */
export function EraseAllSlot({ onResetBookScope }: EraseAllSlotProps) {
  const box = useEraseAll(onResetBookScope);
  if (!box.shown) return null;

  return (
    <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm break-words text-muted-foreground">{ERASE_ALL_HINT}</p>
      <Button
        type="button"
        variant="destructive"
        onClick={box.onOpen}
        className="min-h-11 w-full shrink-0 sm:w-auto"
      >
        {ERASE_ALL_TEXT}
      </Button>
      {box.open && <WhileOpen busy={box.isEraseRunning} />}
      <EraseAllDialog box={box} />
    </CardContent>
  );
}
