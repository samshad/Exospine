import { SettingsPageHeader } from '@/components/domain/SettingsPageHeader';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { SavedReport } from '@/domain';
import { TAX_WORD } from '@/domain';
import { REPORTS_TEXT, SUMMARY_TEXT } from '@/shared/lib/common-texts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { HubSavedChips } from './HubSavedChips';
import { CATEGORY_TEXT } from '../model/category-texts';
import { CUSTOM_REPORT_TEXT } from '../model/custom-report-texts';
import {
  ACCOUNT_YEAR_TEXT,
  CUSTOM_REPORT_PATH,
  MONTHLY_LEDGER_TEXT,
  REPORTS_SUBTITLE_TEXT,
  REPORTS_TAX_SUBTITLE_TEXT,
  type ReportTab,
  SUMMARY_PATH,
} from '../model/report-texts';

const TAB_TEXTS: Readonly<Record<ReportTab, string>> = {
  tax: TAX_WORD,
  'monthly-ledger': MONTHLY_LEDGER_TEXT,
  'account-year': ACCOUNT_YEAR_TEXT,
  category: CATEGORY_TEXT,
};

interface ReportsHubViewProps {
  /** The tabs to show; null until the Tax switch is first read. */
  tabs: readonly ReportTab[] | null;
  /** The address's tab; none is chosen while it is not among `tabs`. */
  tab: ReportTab;
  onTab: (tab: ReportTab) => void;
  /** The chosen tab's panel; only that one renders. */
  panel: ReactNode;
  /** The first Saved Reports (as chips) and how many there are. */
  saved: { chips: readonly SavedReport[]; total: number };
}

/** The Reports hub: header with the Summary and Saved Report buttons, then the tab row and the chosen tab's panel. */
export function ReportsHubView({ tabs, tab, onTab, panel, saved }: ReportsHubViewProps) {
  // Unread, the tab row and the subtitle are blank at their own height, so nothing jumps.
  const chosen = tabs === null || tabs.includes(tab);
  const subtitle =
    tabs === null ? (
      <span aria-hidden="true" className="invisible">
        {REPORTS_SUBTITLE_TEXT}
      </span>
    ) : tabs.includes('tax') ? (
      REPORTS_TAX_SUBTITLE_TEXT
    ) : (
      REPORTS_SUBTITLE_TEXT
    );
  return (
    <div className="flex flex-col gap-4">
      <SettingsPageHeader
        kicker={REPORTS_TEXT}
        title={REPORTS_TEXT}
        subtitle={subtitle}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={SUMMARY_PATH}>{SUMMARY_TEXT}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={CUSTOM_REPORT_PATH}>{CUSTOM_REPORT_TEXT}</Link>
            </Button>
            <HubSavedChips chips={saved.chips} total={saved.total} />
          </>
        }
      />
      <Tabs
        value={chosen ? tab : ''}
        // With none chosen, focus alone would choose the first tab and leave before the panel's button.
        activationMode={chosen ? 'automatic' : 'manual'}
        onValueChange={(value) => {
          const next = tabs?.find((shown) => shown === value);
          if (next !== undefined) onTab(next);
        }}
      >
        {tabs === null ? (
          <div className="h-9" />
        ) : (
          <TabsList
            aria-label={REPORTS_TEXT}
            className="flex-wrap group-data-[orientation=horizontal]/tabs:h-auto"
          >
            {tabs.map((shown) => (
              <TabsTrigger key={shown} value={shown}>
                {TAB_TEXTS[shown]}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
        {chosen && panel !== null ? <TabsContent value={tab}>{panel}</TabsContent> : panel}
      </Tabs>
    </div>
  );
}
