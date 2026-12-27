import { useEditorDelete, useFormatting } from '@/components/domain';
import { useDeleteTaxRate, useUndoDeleteTaxRate } from '@/db';
import {
  cantDeleteTitle,
  type TaxRateRecord,
  taxRateCantDeleteMessage,
  taxRateDisplay,
  type TaxRateUsage,
} from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';

/**
 * Delete of a saved Tax Rate: at once, no confirm, closes the editor, 5 second Undo. A rate in
 * use opens the "Can't delete" dialog instead and the editor stays open.
 */
export function useTaxRateDelete(
  stored: TaxRateRecord | null,
  run: EditorSession['run'],
  archiveInstead: () => void,
) {
  const { marks } = useFormatting();
  return useEditorDelete(stored, run, archiveInstead, {
    noun: 'tax rate',
    describe: (rate, usage: TaxRateUsage) => ({
      title: cantDeleteTitle(taxRateDisplay(rate, marks)),
      message: taxRateCantDeleteMessage(usage),
    }),
    useDelete: useDeleteTaxRate,
    useUndo: useUndoDeleteTaxRate,
    deleteInput: (taxRate) => ({ taxRate }),
    undoInput: ({ itemId }) => ({ itemId }),
  });
}
