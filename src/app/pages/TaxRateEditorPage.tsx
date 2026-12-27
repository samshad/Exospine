import { TaxRateEditor } from '@/features/tax';
import { useParams } from 'react-router';

import { ModalEditorPage } from './ModalEditorPage';

/** The Tax Rate editor dialog over Settings (or the page the user was on). */
export function TaxRateEditorPage() {
  const { taxRateId } = useParams();
  return (
    <ModalEditorPage
      fallback="/settings"
      render={(onClose) => (
        <TaxRateEditor
          key={taxRateId ?? 'new'}
          onClose={onClose}
          {...(taxRateId === undefined ? {} : { taxRateId })}
        />
      )}
    />
  );
}
