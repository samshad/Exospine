import { TRANSFER_TEXT } from '@/domain';

import { footerActions, frameProps } from '../model/entry-editor-data';
import { EDIT_ENTRY_TEXT, NEW_ENTRY_TEXT } from '../model/entry-messages';
import type { TransferEditorData } from '../model/transfer-editor-data';
import { EditorNotices } from './EditorBanner';
import { EditorFooter } from './EditorFooter';
import { EditorFrame } from './EditorFrame';
import type { EditorSectionFrame } from './sections/section-view';
import { TransferFields } from './TransferFields';

// The Transfer form's own markup, so only this View knows where each focus target is.
const FOCUS_TARGETS: Readonly<Record<string, string>> = {
  amount: '#transfer-amount',
  from: '[data-field="from"] [role="combobox"]',
  to: '[data-field="to"] [role="combobox"]',
  fromBook: '[data-field="from-book"] [role="combobox"]',
  toBook: '[data-field="to-book"] [role="combobox"]',
};

/** The new or saved Transfer dialog: the same frame as the Entry editor with the Transfer fields. */
export function TransferEditorView({
  data,
  frame,
}: {
  data: TransferEditorData;
  frame: EditorSectionFrame;
}) {
  const { currency, view } = data;
  const ready = data.status === 'ready';
  const isNew = data.mode === 'new';
  const duplicated = data.mode === 'duplicate';
  const switchable = isNew || data.mode === 'convert';
  // A locked Transfer has nothing to change: the footer only closes.
  const readOnly = view.editable.size === 0 && !isNew;

  return (
    <EditorFrame
      title={isNew || duplicated ? NEW_ENTRY_TEXT : EDIT_ENTRY_TEXT}
      ready={ready && currency !== null}
      loadFailed={data.status === 'error'}
      mode={{
        tabs: switchable
          ? {
              value: 'transfer',
              showTransfer: true,
              onChange: (mode) => {
                if (mode !== 'transfer') data.switchMode(mode);
              },
            }
          : null,
        text: switchable ? null : (view.modeText ?? TRANSFER_TEXT),
      }}
      {...frameProps(data)}
      focusTargets={FOCUS_TARGETS}
      frame={frame}
      footer={(returnFocus) => (
        <EditorFooter
          readOnly={readOnly}
          ready={ready}
          saving={data.saving}
          cancelDisabled={data.writing}
          showAddAnother={isNew || duplicated}
          {...footerActions(view, data)}
          returnFocus={returnFocus}
        />
      )}
    >
      {(slot) =>
        currency !== null && (
          <>
            <EditorNotices notices={data.notices} chips={data.chips} />
            <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
              <TransferFields data={data} currency={currency} slot={slot} />
            </fieldset>
          </>
        )
      }
    </EditorFrame>
  );
}
