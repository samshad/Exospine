import {
  type Book,
  filingBookOf,
  type FilingSlot,
  findSameFiling,
  parseTaxFilingId,
  type TaxFiling,
  utcMillis,
} from '@/domain';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { useRef, useState } from 'react';

import { FilingDialog, type FilingFigureTexts } from './components/FilingDialog';
import { FilingSectionView } from './components/FilingSectionView';
import { type FilingOpening, useFilingDialog } from './hooks/use-filing-dialog';
import { useFiledMoney } from './hooks/use-filed-money';
import { useFilingPayments } from './hooks/use-filing-payments';
import { TaxPaymentWindow } from './TaxPaymentWindow';
import { useFilingUnmark } from './hooks/use-filing-unmark';
import { useUnfiledPayments } from './hooks/use-unfiled-payments';
import { filedLines, figuresDiffer, keepTodayLabel, keptLines } from './model/filed-lines';
import { type FilingSectionState, filingSectionOf, todayFigures } from './model/filing-section';
import { coversText, FIGURES_TOO_LARGE_TEXT } from './model/filing-texts';

function newFilingOpening(slot: FilingSlot): FilingOpening | null {
  const { period, pick, books, today, blocks, filtersCount } = slot;
  const id = parseTaxFilingId(newId());
  if (!id.ok || pick === 'home' || period.from === null) return null;
  // Narrowed figures must never be kept.
  if (blocks === null || filtersCount > 0) return null;
  const bookId = filingBookOf(pick, books);
  return {
    mode: 'new',
    id: id.value,
    openedAt: utcMillis(deviceNow()),
    period: { periodStart: period.from, periodEnd: period.to },
    bookId,
    figures: todayFigures(slot),
    covers: coversText(bookId, books),
    today,
  };
}

/** The filing's own dates and Book, never the page's period or pick. */
function editFilingOpening(filing: TaxFiling, slot: FilingSlot): FilingOpening {
  const { books, today } = slot;
  const { periodStart, periodEnd, bookId } = filing;
  // Today's figures are those of the page, so only the page's own filing can take them.
  const isOwn = filingSectionOf(slot)?.own?.id === filing.id;
  const now = isOwn ? todayFigures(slot) : null;
  return {
    mode: 'edit',
    filing,
    offered: now !== null && figuresDiffer(filing.filedFigures, now) ? now : null,
    period: { periodStart, periodEnd },
    covers: coversText(bookId, books),
    today,
  };
}

/** What the buttons stand for: the period, the pick and the filings shown. */
function buttonsKey({ period, pick }: FilingSlot, { own, others }: FilingSectionState): string {
  const ids = [...(own === null ? [] : [own]), ...others].map((filing) => filing.id).sort();
  return [period.from, period.to, pick, ...ids].join(' ');
}

function figureTexts(
  opening: FilingOpening,
  money: ReturnType<typeof useFiledMoney>,
): FilingFigureTexts {
  if (opening.mode === 'edit') {
    const { offered } = opening;
    return { lines: [], offer: offered === null ? null : keepTodayLabel(offered, money) };
  }
  const { figures } = opening;
  const lines = figures === null ? [FIGURES_TOO_LARGE_TEXT] : keptLines(figures, money);
  return { lines, offer: null };
}

interface OpenDialogProps {
  opening: FilingOpening;
  books: readonly Book[];
  onClose: () => void;
  onCloseAutoFocus: (event: Event, saved: boolean) => void;
  /** False when the filing on record has gone meanwhile. */
  onEditSame: () => boolean;
}

function OpenFilingDialog(props: OpenDialogProps) {
  const { opening, books, onClose, onCloseAutoFocus, onEditSame } = props;
  const data = useFilingDialog(opening, books, onClose);
  const money = useFiledMoney();
  return (
    <FilingDialog
      mode={opening.mode}
      {...opening.period}
      covers={opening.covers}
      data={data}
      figures={figureTexts(opening, money)}
      onEditSame={() => {
        if (!onEditSame()) data.dismissAlreadyFiled();
      }}
      onCloseAutoFocus={(event) => {
        onCloseAutoFocus(event, data.saved.current);
      }}
    />
  );
}

/**
 * The filing section of the Tax Report. Its props are the report's slot; with a `status` of null it
 * draws nothing but still keeps an open dialog.
 */
export function FilingSection(slot: FilingSlot) {
  const section = filingSectionOf(slot);
  const { from, to } = slot.period;
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useReturnFocus();
  const [opening, setOpening] = useState<FilingOpening | null>(null);
  /** The opening whose dialog another one took the place of. */
  const replaced = useRef<FilingOpening | null>(null);
  const { unmark, busy } = useFilingUnmark(heading);
  const money = useFiledMoney();
  const settlement = useFilingPayments(slot, money);
  const unfiled = useUnfiledPayments(money);
  const linesOf = (filing: TaxFiling, now = null as ReturnType<typeof todayFigures>) =>
    filing.filedFigures === null ? [] : filedLines(filing.filedFigures, now, money);

  const mark = () => {
    const opened = newFilingOpening(slot);
    if (opened === null) return;
    opener.remember();
    setOpening(opened);
  };

  const edit = (filing: TaxFiling) => {
    opener.remember();
    setOpening(editFilingOpening(filing, slot));
  };

  // The edit dialog takes the new one's place. No `remember()`: the pressed button goes with its
  // dialog, so the first opener stays.
  const editSame = (refused: Extract<FilingOpening, { mode: 'new' }>) => {
    const { id, period, bookId } = refused;
    const wanted = { id, ...period, bookId, taxLabel: null };
    const same = findSameFiling(wanted, slot.filings, slot.books);
    if (same === null) return false;
    replaced.current = refused;
    setOpening(editFilingOpening(same, slot));
    return true;
  };

  /** Where a closed window's focus goes when no button took it. */
  const toHeading = (event: Event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    heading.current?.focus();
  };

  // Back to the button, or to the heading after a new filing and when the button has gone.
  const returnFocus = (event: Event, closed: FilingOpening, saved: boolean) => {
    // A replaced dialog closes a tick after the new one has the focus: it moves none.
    if (closed === replaced.current) {
      event.preventDefault();
      return;
    }
    if (!(saved && closed.mode === 'new')) opener.onCloseAutoFocus(event);
    toHeading(event);
  };

  return (
    <>
      {section !== null && from !== null && (
        <FilingSectionView
          section={section}
          dates={{ periodStart: from, periodEnd: to }}
          buttonsKey={buttonsKey(slot, section)}
          headingRef={heading}
          onMark={mark}
          ownLines={section.own === null ? [] : linesOf(section.own, todayFigures(slot))}
          linesOf={(filing) => linesOf(filing)}
          books={slot.books}
          onEdit={edit}
          busy={busy}
          onUnmark={unmark}
          payments={settlement.payments}
          unfiled={unfiled}
        />
      )}
      {settlement.open !== null && (
        <TaxPaymentWindow
          key={settlement.open.opening.id}
          {...settlement.open}
          onClose={settlement.close}
          onCloseAutoFocus={(event) => {
            settlement.returnFocus(event);
            toHeading(event);
          }}
        />
      )}
      {opening !== null && (
        <OpenFilingDialog
          key={opening.mode === 'new' ? opening.id : opening.filing.id}
          opening={opening}
          books={slot.books}
          onClose={() => {
            setOpening(null);
          }}
          onCloseAutoFocus={(event, saved) => {
            returnFocus(event, opening, saved);
          }}
          onEditSame={() => opening.mode === 'new' && editSame(opening)}
        />
      )}
    </>
  );
}
