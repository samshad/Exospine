import { Button } from '@/components/ui/button';

import { TURN_ON_TAX_TEXT } from '../model/custom-report-texts';
import { TAX_OFF_HINT_TEXT, TAX_OFF_TITLE_TEXT } from '../model/report-texts';

/** What a Tax address shows while Tax is off, with the one tap that turns it on. */
export function TaxOffPanel({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border px-4 py-12 text-center">
      <h2 className="font-medium">{TAX_OFF_TITLE_TEXT}</h2>
      <p className="text-sm text-muted-foreground">{TAX_OFF_HINT_TEXT}</p>
      <Button type="button" variant="outline" onClick={onTurnOn}>
        {TURN_ON_TAX_TEXT}
      </Button>
    </div>
  );
}
