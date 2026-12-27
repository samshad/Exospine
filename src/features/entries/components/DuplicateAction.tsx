import { DiscardDialog } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { useState } from 'react';

import { DISCARD_TITLE } from '../model/tax-convert';

/** The footer's Duplicate button; with unsaved edits it asks before the copy replaces them. */
export function DuplicateAction({
  dirty,
  saving,
  duplicate,
  returnFocus,
}: {
  dirty: boolean;
  saving: boolean;
  duplicate: () => void;
  returnFocus: () => void;
}) {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="sm:mr-auto"
        disabled={saving}
        onClick={() => {
          if (dirty) setAsk(true);
          else duplicate();
        }}
      >
        Duplicate
      </Button>
      <DiscardDialog
        open={ask}
        saving={saving}
        title={DISCARD_TITLE}
        discardLabel="Discard and duplicate"
        message="The copy is made from the saved entry. Your unsaved changes in this entry will be discarded."
        keepEditing={() => {
          setAsk(false);
        }}
        discard={() => {
          setAsk(false);
          duplicate();
        }}
        returnFocus={returnFocus}
      />
    </>
  );
}
