import { EditorDialog } from '@/components/domain';
import { KeptLine } from '@/components/domain/KeptLine';
import type { CurrencyCode } from '@/domain';
import { useRef } from 'react';

import type { ContributionData } from '../model/contribution-form';
import {
  CONTRIBUTION_LOAD_FAILED_TEXT,
  DISCARD_TEXT,
  RECURRING_CONTRIBUTION_TEXT,
} from '../model/goal-text';
import { ContributionFields } from './ContributionFields';

/** The Recurring contribution dialog over the Goal page: one Repeating Transfer or Income Entry linked to the Goal. */
export function RecurringContributionDialog({
  data,
  currency,
}: {
  data: ContributionData;
  currency: CurrencyCode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <EditorDialog
      title={RECURRING_CONTRIBUTION_TEXT}
      loadFailed={data.status === 'error' ? CONTRIBUTION_LOAD_FAILED_TEXT : null}
      closeLabel="Close"
      editor={data}
      saveBlocked={data.held || !data.view?.canSave}
      formRef={formRef}
      fallbackFocus="#contribution-amount"
      discardMessage={DISCARD_TEXT}
    >
      <ContributionFields data={data} currency={currency} />
      <KeptLine kept={data.kept} unsavedCount={data.unsavedCount} />
    </EditorDialog>
  );
}
