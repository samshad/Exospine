import { ACCOUNTS_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import { accountLabel, type Account, type AccountId, type EntryFilter } from '@/domain';

import { ChoiceList, PanelSection } from './ChoiceList';
import type { SectionProps } from './PanelSections';

/** The sub-heading over closed Accounts. */
const CLOSED_ACCOUNTS_HEADING = 'Closed accounts';

/**
 * The Accounts choices. With `closedGroup`, open Accounts come first and closed ones sit under
 * their own sub-heading.
 */
export function AccountsSection<D extends Pick<EntryFilter, 'accountIds'>>({
  draft,
  onDraft,
  accounts,
  closedGroup = false,
}: SectionProps<D> & { accounts: readonly Account[]; closedGroup?: boolean }) {
  const option = (a: Account) => ({ value: a.id, label: accountLabel(a) });
  const options = closedGroup
    ? [
        ...accounts.filter((a) => !a.isClosed).map(option),
        ...accounts
          .filter((a) => a.isClosed)
          .map((a) => ({ ...option(a), group: CLOSED_ACCOUNTS_HEADING })),
      ]
    : accounts.map(option);
  return (
    <PanelSection title={ACCOUNTS_TEXT}>
      <ChoiceList<AccountId>
        legend={ACCOUNTS_TEXT}
        options={options}
        selected={draft.accountIds}
        onToggle={(id) => {
          onDraft({ ...draft, accountIds: toggled(draft.accountIds, id) });
        }}
      />
    </PanelSection>
  );
}
