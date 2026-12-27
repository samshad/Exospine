import { Button } from '@/components/ui/button';

import { RESPREAD_TEXT } from '../model/loan-text';

/** "Respread" on an Installments Loan: rebuilds the waiting Installments over what is left (story 90). */
export function RespreadButton({
  saving,
  onRespread,
}: {
  saving: boolean;
  onRespread: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="max-[359px]:w-full"
      disabled={saving}
      onClick={onRespread}
    >
      {RESPREAD_TEXT}
    </Button>
  );
}
