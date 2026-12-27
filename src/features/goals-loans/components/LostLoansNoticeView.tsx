import { DeleteDialog } from '@/components/domain';
import { SteadyButton } from '@/components/domain/SteadyButton';
import { useId } from 'react';

import {
  type LostLoansNoticeData,
  MOVE_LOST_TEXT,
  MOVE_LOST_WARNING,
} from '../model/lost-loans-text';

/** Installments whose Loan does not exist, and the button that moves them away after a question. */
export function LostLoansNoticeView({ notice }: { notice: LostLoansNoticeData }) {
  const { text, saving, question, onAsk, onCancel, onConfirm } = notice;
  const textId = useId();
  return (
    <div
      role="status"
      aria-labelledby={textId}
      className="flex flex-col items-start gap-2 rounded-lg border p-3 not-last:mb-2"
    >
      <p id={textId} className="max-w-full break-words">
        {text}
      </p>
      <SteadyButton
        variant="outline"
        className="max-[359px]:w-full"
        aria-describedby={textId}
        off={saving}
        onClick={onAsk}
      >
        {MOVE_LOST_TEXT}
      </SteadyButton>
      <DeleteDialog
        open={question !== null}
        title={question ?? ''}
        message={MOVE_LOST_WARNING}
        pressGuard
        onClose={onCancel}
        actions={[
          { key: 'move', label: MOVE_LOST_TEXT, variant: 'destructive', onSelect: onConfirm },
        ]}
      />
    </div>
  );
}
