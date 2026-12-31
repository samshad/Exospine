import { HeldHeight } from '@/components/domain/HeldHeight';
import { PresetPeriodPicker } from '@/components/domain/period/PresetPeriodPicker';

import { LoadError } from '@/components/domain';

import type { CustomReportData } from '../model/custom-report-data';
import { REPORT_ERROR_TEXT } from '../model/custom-report-texts';
import { STALE_SAVED_REPORT_TEXT } from '../model/report-view-texts';
import { BreakdownView } from './BreakdownView';
import { CompareSides } from './CompareSides';
import { CompareView } from './CompareView';
import { CustomReportHeader } from './CustomReportHeader';
import { ReportCriteriaChips } from './ReportCriteriaChips';
import { ReportEmpty } from './ReportEmpty';
import { ReportFiltersPanel } from './ReportFiltersPanel';
import { ReportList } from './ReportList';
import { ReportTiles } from './ReportTiles';
import { ReportViewControls, ReportViewSwitch } from './ReportViewSwitch';
import { SaveReportDialog } from './SaveReportDialog';
import { TaxOffNote } from './TaxOffNote';
import { TrendControls, TrendView } from './TrendView';

/**
 * The Custom Report's layout (docs/srs/03 §2.6.6): the header, then the Filters panel (beside the
 * results from 928 px, a sheet below) and the results column (rule 11): the View switch and its help
 * line, the period selector, the view's own controls, the criteria chips, the tiles (not in Compare,
 * D40) and the view.
 */
export function CustomReportView({ data }: { data: CustomReportData }) {
  const dialog = data.save?.dialog ?? data.saved?.dialog ?? null;
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <CustomReportHeader
        title={data.title}
        onSave={data.save === null ? null : data.save.onOpen}
        saved={data.saved}
        csv={data.csv}
        panelOpen={data.wide ? data.panelOpen : data.panel.sheetOpen}
        onTogglePanel={data.onTogglePanel}
      />
      {data.staleNotice && (
        <p role="status" className="min-w-0 text-sm wrap-anywhere text-muted-foreground">
          {STALE_SAVED_REPORT_TEXT}
        </p>
      )}
      <div className="flex min-w-0 gap-4">
        <ReportFiltersPanel data={data} />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <fieldset
            disabled={!data.editable}
            className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
          >
            <ReportViewSwitch views={data.views} />
            <PresetPeriodPicker
              value={data.filter.period}
              onChange={data.onPeriod}
              ctx={data.periodCtx}
              onCycleStartDay={data.onCycleStartDay}
            />
            <ReportViewControls views={data.views} />
            <TrendControls views={data.views} />
            {data.views.compare !== null && (
              <CompareSides
                views={data.views}
                compare={data.views.compare}
                ctx={data.periodCtx}
                onCycleStartDay={data.onCycleStartDay}
              />
            )}
            {data.saved?.taxNote && <TaxOffNote onTurnOn={data.saved.taxNote.onTurnOn} />}
            <ReportCriteriaChips
              chips={data.chips}
              onOpen={data.onOpenGroup}
              onRemove={data.onRemoveChip}
              onClearAll={data.panel.onClearAll}
            />
          </fieldset>
          <HeldHeight
            loading={data.results.status === 'loading'}
            className="flex min-w-0 flex-col gap-4"
          >
            {data.results.status === 'error' && (
              <LoadError message={REPORT_ERROR_TEXT} onRetry={data.results.onRetry} />
            )}
            {data.results.status === 'ready' && (
              <>
                {data.views.compare === null && (
                  <ReportTiles totals={data.results.totals} taxOn={data.panel.taxOn} />
                )}
                {data.results.empty ? (
                  <ReportEmpty lines={data.results.emptyLines} />
                ) : data.views.compare !== null ? (
                  <CompareView compare={data.views.compare} />
                ) : data.views.shown === 'breakdown' ? (
                  <BreakdownView views={data.views} />
                ) : data.views.shown === 'trend' ? (
                  <TrendView views={data.views} />
                ) : (
                  <ReportList results={data.results} />
                )}
              </>
            )}
          </HeldHeight>
        </div>
      </div>
      {dialog !== null && <SaveReportDialog data={dialog} />}
    </section>
  );
}
