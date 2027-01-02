import { useFormatting } from '@/components/domain/formatting-context';
import type { BookScope, Entry, TransferDraft } from '@/domain';
import { useState } from 'react';

import { EntryEditorView } from './components/EntryEditorView';
import { TaxSettlementEditorView } from './components/TaxSettlementEditorView';
import { TransferEditorView } from './components/TransferEditorView';
import { EDITOR_SECTIONS } from './hooks/sections/registry';
import { useEntryEditor } from './hooks/use-entry-editor';
import { useFiledBanner } from './hooks/use-filed-banner';
import { useRouteEntry } from './hooks/use-route-entry';
import { useTaxSettlementEditor } from './hooks/use-tax-settlement-editor';
import { useTransferEditor } from './hooks/use-transfer-editor';
import type { EntryForm } from './model/entry-form';
import {
  carrySlices,
  type EntryCarry,
  noteOfSlices,
  noteToSlice,
  type TransferCarry,
  withPickedBook,
} from './model/sections/section-carry';
import { type EntryStart, transferPrefill, type TransferPrefill } from './model/entry-start';
import { goalTurnedBack } from './model/sections/goal';
import type { SectionSlices } from './model/sections/section-model';
import { taxConvertNotice } from './model/sections/tax-convert';
import { backFromConvert, convertSeed, convertSource } from './model/transfer-convert';
import { transferCarryFromEntry } from './model/transfer-form';

interface EntryEditorProps {
  onClose: () => void;
  /** Runs once "Save & add another" has saved: the address's held amount is used up. */
  onAddedAnother: () => void;
  entryId?: string | undefined;
  accountParam?: string | undefined;
  viewedBook: BookScope;
  /** `transfer` opens the new-Transfer form (a new Entry only). */
  mode?: 'transfer' | undefined;
  /** An Account id preselected as the Transfer's From. */
  from?: string | undefined;
  /** An Account id preselected as the Transfer's To (a Goal link). */
  to?: string | undefined;
  /** A new Entry's opening state: Add Scheduled sets `schedule`; a Calendar day sets `date`; a Budget sets `book` and `side`, a Manual one `budget` too; a Goal sets `goal`, `amountMinor` and `categoryId`. */
  start?: EntryStart | undefined;
}

type Shown =
  | { kind: 'entry'; carry?: EntryCarry }
  | {
      kind: 'transfer';
      seed?: TransferCarry;
      /** The address's To, amount and Goal; only the Transfer the address opened. */
      prefill?: TransferPrefill;
      convert?: Converting;
      duplicate?: TransferDraft;
    };

/** The Entry being converted, and its Entry form as it was, to return to unchanged. */
interface Converting {
  entry: Entry;
  back: { core: EntryForm; slices: SectionSlices };
  /** The plain warning that saving as a Transfer removes the Entry's tax, or null without tax. */
  taxNotice: string | null;
}

/** Route-level editor: the Entry form, or on a new Entry the Transfer form; each calls its Container hook. */
export function EntryEditor(props: EntryEditorProps) {
  const { mode, from, to, ...entryProps } = props;
  const [shown, setShown] = useState<Shown>(() => {
    if (mode !== 'transfer' || props.entryId !== undefined) return { kind: 'entry' };
    const prefill = transferPrefill(props.start, to);
    return { kind: 'transfer', ...(prefill === undefined ? {} : { prefill }) };
  });
  const [converts, setConverts] = useState(false);
  const peek = useRouteEntry(props.entryId);
  // A Transfer whose row is gone keeps its own editor, which closes itself or says so.
  const [lastRead, setLastRead] = useState<Entry | null>(null);
  if (peek.entry !== null && peek.entry !== lastRead) setLastRead(peek.entry);
  const opened = peek.entry ?? lastRead;
  // Wait for the kind, so a Transfer half never flashes the Entry form.
  if (peek.waiting) return null;
  // A saved Transfer half opens the Transfer form, which edits both halves.
  // (A converting Entry becomes a Transfer when it saves; its own form stays until it closes.)
  const converting = shown.kind === 'transfer' && shown.convert !== undefined;
  // (A duplicate is a new Transfer: the saved half stays on the route, but the form is not it.)
  const duplicating = shown.kind === 'transfer' && shown.duplicate !== undefined;
  if (opened?.kind === 'transfer' && !converting && !duplicating) {
    return (
      <TransferEditor
        key="saved"
        onClose={props.onClose}
        onAddedAnother={props.onAddedAnother}
        viewedBook={props.viewedBook}
        taxNotice={null}
        half={opened}
        gone={peek.entry === null}
        onLeave={noCarry}
        onDuplicate={(draft) => {
          setShown({ kind: 'transfer', duplicate: draft });
        }}
      />
    );
  }
  // "Make it a tax payment" stores the new kind before the Entry form closes.
  if (opened?.kind === 'tax-settlement' && !converts) {
    return <TaxSettlementEditor entry={opened} onClose={props.onClose} />;
  }
  if (shown.kind === 'transfer') {
    return (
      <TransferEditor
        key="form"
        onClose={props.onClose}
        onAddedAnother={props.onAddedAnother}
        viewedBook={props.viewedBook}
        taxNotice={shown.convert?.taxNotice ?? null}
        {...(from === undefined ? {} : { fromParam: from })}
        {...(shown.seed === undefined ? {} : { seed: shown.seed })}
        {...(shown.prefill === undefined ? {} : { prefill: shown.prefill })}
        {...(shown.convert === undefined ? {} : { convertFrom: shown.convert.entry })}
        // Saving it without its Entry would store only the new half; one no longer posted is refused.
        gone={converting && peek.entry?.status !== 'posted'}
        {...(shown.duplicate === undefined ? {} : { duplicateOf: shown.duplicate })}
        onLeave={(left) => {
          const carry = noteToSlice(left);
          const back = shown.convert?.back;
          setShown({
            kind: 'entry',
            carry: back
              ? {
                  core: backFromConvert(back.core, carry.core),
                  slices: goalTurnedBack(back.slices, carry.slices),
                }
              : withPickedBook(carry, shown.seed?.pickedBook),
          });
        }}
      />
    );
  }
  return (
    <StandardEditor
      {...entryProps}
      {...(shown.carry === undefined ? {} : { carry: shown.carry })}
      {...(peek.entry !== null && (converts || peek.entry.kind === 'standard')
        ? { saved: peek.entry }
        : {})}
      onConverting={setConverts}
      gone={peek.entry === null}
      onTransfer={(seed, convert) => {
        setShown({ kind: 'transfer', seed, ...(convert === undefined ? {} : { convert }) });
      }}
    />
  );
}

const noCarry = () => undefined;

function TaxSettlementEditor({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { data, frame } = useTaxSettlementEditor(entry, onClose);
  return <TaxSettlementEditorView data={data} frame={frame} direction={entry.direction} />;
}

function StandardEditor({
  onTransfer,
  saved,
  gone,
  ...options
}: Omit<EntryEditorProps, 'mode' | 'from' | 'to'> & {
  carry?: EntryCarry;
  onConverting: (converting: boolean) => void;
  /** The saved Standard Entry being edited, when there is one. */
  saved?: Entry;
  /** No saved row is there now; also on a new Entry. */
  gone: boolean;
  onTransfer: (seed: TransferCarry, convert?: Converting) => void;
}) {
  const { data, frame } = useEntryEditor(options);
  const formatting = useFormatting();
  const filed = useFiledBanner(data.form.occurredOn, data.form.bookId);
  // A list the form needs that cannot be read shows the failure, not a form that loads for ever.
  // So does an Entry that is gone, once the editor is on: a save of it would change nothing.
  const lost = gone && data.mode === 'edit' && !data.saving;
  const opened = { ...data, loadFailed: data.loadFailed || data.status === 'error' || lost };
  // Only a posted Entry becomes a Transfer: a waiting or skipped one has moved no money.
  const convertible =
    saved?.status === 'posted' && data.mode === 'edit' && data.view.actions.modeControl;
  return (
    <EntryEditorView
      data={
        // No filed banner on an Entry that cannot be saved.
        filed === null || data.view.readOnly
          ? opened
          : { ...opened, notices: [filed, ...data.notices] }
      }
      frame={frame}
      // Only on /entries/new: a Duplicate made on /entries/:id lives in this hook, so leaving
      // for the Transfer form and back would reopen the saved Entry with the carried edits.
      {...(options.entryId === undefined && data.mode === 'new'
        ? {
            onTransfer: () => {
              // A save in flight finishes first; switching now would unmount it.
              if (!data.saving)
                onTransfer({
                  core: transferCarryFromEntry(data.form, noteOfSlices(data.slices)),
                  slices: carrySlices(data.slices, EDITOR_SECTIONS),
                  pickedBook: data.form.bookPickedByHand ? data.form.bookId : undefined,
                });
            },
          }
        : convertible
          ? {
              onTransfer: () => {
                if (!data.saving) {
                  onTransfer(convertSeed(data.form, data.slices, EDITOR_SECTIONS), {
                    entry: convertSource(saved, data.form, data.accounts),
                    back: { core: data.form, slices: data.slices },
                    taxNotice: taxConvertNotice(
                      data.slices.tax,
                      data.form.amountText,
                      data.currency,
                      formatting,
                    ),
                  });
                }
              },
            }
          : {})}
    />
  );
}

function TransferEditor({
  taxNotice,
  gone = false,
  ...props
}: Parameters<typeof useTransferEditor>[0] & {
  taxNotice: string | null;
  /** The saved row is no longer there: said once the editor is on. */
  gone?: boolean;
}) {
  const { data, frame } = useTransferEditor(props);
  const status = gone && !data.saving ? 'error' : data.status;
  const notices = taxNotice === null ? data.notices : [taxNotice, ...data.notices];
  return <TransferEditorView data={{ ...data, status, notices }} frame={frame} />;
}
