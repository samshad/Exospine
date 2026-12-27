import { SteadyButton } from '@/components/domain/SteadyButton';
import type { LoanId, SetOption } from '@/domain';
import { useId, useState } from 'react';

import {
  type LoanRepairText,
  type LoanRepairWay,
  REMOVE_OTHERS_TEXT,
} from '../model/loan-repair-text';
import { EDIT_LOAN_TEXT } from '../model/loan-text';
import { LoanEditLink } from './LoanEditLink';

export interface LoanRepairData {
  readonly text: LoanRepairText;
  /** Also while the Save Tracker keeps the write. */
  readonly saving: boolean;
  readonly onRemove: (option: SetOption) => void;
}

/** The sets to pick from, one below the other; long amounts wrap. */
function WayPicker({
  question,
  ways,
  picked,
  held,
  onPick,
}: {
  question: string;
  ways: readonly LoanRepairWay[];
  picked: LoanRepairWay | undefined;
  /** While a save waits, the set it keeps cannot be changed. */
  held: boolean;
  onPick: (option: SetOption) => void;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} className="flex w-full flex-col gap-2">
      <span id={id} className="font-medium">
        {question}
      </span>
      {ways.map((way) => (
        <label
          key={way.option.stays.createdAt}
          className="flex w-full cursor-pointer items-start gap-3 rounded-md border px-3 py-2 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default"
        >
          <input
            type="radio"
            name={id}
            className="mt-1 shrink-0"
            checked={way === picked}
            disabled={held}
            onChange={() => {
              onPick(way.option);
            }}
          />
          <span className="min-w-0 wrap-anywhere">{way.label}</span>
        </label>
      ))}
    </div>
  );
}

/** Which Installments stay and which go, and the button that removes the others. */
export function LoanRepairChoice({ loanId, repair }: { loanId: LoanId; repair: LoanRepairData }) {
  const { question, ways } = repair.text;
  // The option itself, not its place: when the stored rows change, the pick is open again.
  const [chosen, setChosen] = useState<SetOption | null>(null);
  const way = question === null ? ways[0] : ways.find(({ option }) => option === chosen);
  return (
    <>
      {question !== null && (
        <WayPicker
          question={question}
          ways={ways}
          picked={way}
          held={repair.saving}
          onPick={setChosen}
        />
      )}
      {way?.lines.map((line) => (
        <p key={line} className="max-w-full wrap-anywhere">
          {line}
        </p>
      ))}
      <div className="flex max-w-full flex-wrap gap-2 max-[359px]:w-full max-[359px]:flex-col">
        <SteadyButton
          variant="default"
          disabled={way === undefined && chosen === null}
          // Also when the pick went because the Loan changed: a pressed button keeps the focus.
          off={repair.saving || way === undefined}
          onClick={() => {
            if (way !== undefined) repair.onRemove(way.option);
          }}
        >
          {REMOVE_OTHERS_TEXT}
        </SteadyButton>
        <LoanEditLink loanId={loanId} text={EDIT_LOAN_TEXT} />
      </div>
    </>
  );
}
