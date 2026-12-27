import { useSetTaxEnabled } from '@/db';
import { TAX_WORD } from '@/domain';
import { saveFailedText } from '@/shared/lib/manage-row-texts';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

import { TAX_TURNED_ON_TEXT } from '../model/custom-report-texts';

/** The Tax switch itself, for the feature's pages, which never read `src/db` themselves. */
export { useTaxEnabled } from '@/db';

/** "Turn on Tax": saves the switch with its toast; a second press while it saves does nothing. */
export function useTurnOnTax(): () => void {
  const setTax = useSetTaxEnabled();
  return () => {
    if (setTax.isPending) return;
    void setTax
      .mutateAsync(true)
      .then(() => toast(TAX_TURNED_ON_TEXT))
      .catch((error: unknown) => {
        toastIfNotKept(error, saveFailedText(TAX_WORD));
      });
  };
}
