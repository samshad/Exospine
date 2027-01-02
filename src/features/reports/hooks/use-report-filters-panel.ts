import { useDeviceToday } from '@/components/domain';
import { useFormatting } from '@/components/domain/formatting-context';
import { sessionInMarks } from '@/components/domain/session-in-marks';
import { useCategoryHelp } from '@/db';
import { useFilterLinks } from '@/db/loans';
import {
  type Account,
  activeFilterCount,
  type BookScope,
  type Budget,
  type Category,
  cleanFilter,
  currenciesOfAccounts,
  type EntryFilter,
  keepTaxedOnly,
  withTaxedOnlySetting,
} from '@/domain';
import { useMemo, useState } from 'react';

import {
  type LedgerPanel,
  type PanelSession,
  panelFilterOf,
  sessionWithPanel,
} from '../model/ledger-data';

interface ReportFiltersPanelInput<T extends PanelSession> {
  /** The report's session, holding the panel part, and its change. */
  readonly session: T;
  readonly update: (change: (before: T) => T) => void;
  /** The Book scope the Loans to pick from are read in. */
  readonly scope: BookScope;
  /** The caller's own reads; undefined while loading. */
  readonly accounts: readonly Account[] | undefined;
  readonly categories: readonly Category[] | undefined;
  readonly budgets: readonly Budget[] | undefined;
  /** A report of one Account offers no Account choice and drops stored ones. Default false. */
  readonly oneAccount?: boolean;
  /** Whether the page offers "Taxed only" now (Tax is on); else it is ignored and kept. Default false. */
  readonly taxedOnly?: boolean;
}

/**
 * A report's Filters panel: whether it is open, the stored choices in force (ids that no longer exist
 * dropped), how many kinds are on and what the panel is fed with.
 */
export function useReportFiltersPanel<T extends PanelSession>({
  session,
  update,
  scope,
  accounts,
  categories,
  budgets,
  oneAccount = false,
  taxedOnly = false,
}: ReportFiltersPanelInput<T>): {
  readonly filter: EntryFilter;
  readonly filtersCount: number;
  readonly panel: LedgerPanel;
} {
  const [panelOpen, setPanelOpen] = useState(false);
  const { marks, olderMarks } = useFormatting();
  const stored = useMemo(
    () => panelFilterOf(sessionInMarks(session, marks, olderMarks), oneAccount),
    [session, marks, olderMarks, oneAccount],
  );
  const links = useFilterLinks(scope, stored, panelOpen);
  // Only while the panel asks for it: a mounted read holds up every save on the page.
  const helpRead = useCategoryHelp(useDeviceToday(), panelOpen);
  const shown = useMemo(
    () =>
      withTaxedOnlySetting(
        cleanFilter(stored, accounts, categories, budgets, links.goals, links.loans),
        taxedOnly,
      ),
    [stored, accounts, categories, budgets, links.goals, links.loans, taxedOnly],
  );
  return {
    filter: shown,
    filtersCount: activeFilterCount(shown, marks),
    panel: {
      open: panelOpen && helpRead.ready,
      onOpenChange: setPanelOpen,
      filter: shown,
      categories: categories ?? [],
      help: helpRead.help,
      budgets: budgets ?? [],
      goals: links.goals ?? [],
      loans: links.loans ?? [],
      accounts: accounts ?? [],
      currencies: currenciesOfAccounts(accounts ?? []),
      onApply: (applied) => {
        update((before) =>
          sessionWithPanel(before, keepTaxedOnly(applied, stored, taxedOnly), marks),
        );
      },
      hideAccounts: oneAccount,
      showTaxedOnly: taxedOnly,
    },
  };
}
