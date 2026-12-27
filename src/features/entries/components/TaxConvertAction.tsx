import { DiscardDialog } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { useRef, useState } from 'react';

import { DISCARD_MESSAGE, DISCARD_TITLE, MAKE_TAX_PAYMENT_TEXT } from '../model/tax-convert';

/** The footer's "Make it a tax payment"; with unsaved edits it asks before the window opens. */
export function TaxConvertAction({
  dirty,
  saving,
  open,
  returnFocus,
}: {
  dirty: boolean;
  saving: boolean;
  open: (from: HTMLElement) => void;
  returnFocus: () => void;
}) {
  const [ask, setAsk] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const press = () => {
    if (button.current !== null) open(button.current);
  };
  return (
    <>
      <Button
        ref={button}
        type="button"
        variant="ghost"
        disabled={saving}
        onClick={() => {
          if (dirty) setAsk(true);
          else press();
        }}
      >
        {MAKE_TAX_PAYMENT_TEXT}
      </Button>
      <DiscardDialog
        open={ask}
        saving={saving}
        title={DISCARD_TITLE}
        discardLabel="Discard and continue"
        message={DISCARD_MESSAGE}
        keepEditing={() => {
          setAsk(false);
        }}
        discard={() => {
          setAsk(false);
          press();
        }}
        returnFocus={returnFocus}
      />
    </>
  );
}
