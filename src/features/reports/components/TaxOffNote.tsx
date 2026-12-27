import { Button } from '@/components/ui/button';

import { TAX_OFF_NOTE_TEXT, TURN_ON_TAX_TEXT } from '../model/custom-report-texts';

/**
 * The note above a Saved Report's chips while Tax is off and the report keeps tax settings it does not
 * use (story 127, 128). The text wraps and the button sits under it, so nothing scrolls at 320 px.
 */
export function TaxOffNote({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 rounded-md border bg-muted/40 p-3">
      <p className="min-w-0 text-sm wrap-anywhere">{TAX_OFF_NOTE_TEXT}</p>
      <Button type="button" variant="outline" size="sm" onClick={onTurnOn}>
        {TURN_ON_TAX_TEXT}
      </Button>
    </div>
  );
}
