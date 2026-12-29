import { type EntryEditorData, footerActions, frameProps } from '../model/entry-editor-data';
import { EDIT_ENTRY_TEXT, NEW_ENTRY_TEXT } from '../model/entry-messages';
import { CopyToAccountDialog } from './CopyToAccountDialog';
import { EditorNotices } from './EditorBanner';
import { EditorFooter } from './EditorFooter';
import { EditorFrame } from './EditorFrame';
import { EntryCoreFields } from './EntryCoreFields';
import { EntryExtraFields } from './EntryExtraFields';
import { TaxConvertDialog } from './TaxConvertDialog';
import type { EditorSectionFrame } from './sections/section-view';

// The editor's own markup, so only the View knows where each field's focus target is.
const FOCUS_TARGETS: Readonly<Record<string, string>> = {
  amount: '#entry-amount',
  date: '[data-field="date"] input',
  account: '[data-field="account"] [role="combobox"]',
  category: '[data-field="category"] button',
  book: '[data-field="book"] [role="combobox"]',
};

/** The "New entry" or "Edit entry" dialog: at most 640 wide, full screen on a phone. */
export function EntryEditorView({
  data,
  frame,
  onTransfer,
}: {
  data: EntryEditorData;
  frame: EditorSectionFrame;
  /** Switches a new Entry to the Transfer form; leave out where Transfer is not offered. */
  onTransfer?: () => void;
}) {
  const { currency, view } = data;

  return (
    <EditorFrame
      title={data.mode === 'edit' ? EDIT_ENTRY_TEXT : NEW_ENTRY_TEXT}
      loadFailed={data.loadFailed}
      ready={data.status === 'ready' && currency !== null}
      mode={{
        tabs: view.actions.modeControl
          ? {
              value: data.form.mode,
              showTransfer: onTransfer !== undefined,
              onChange: (mode) => {
                if (mode === 'transfer') onTransfer?.();
                else data.changeMode(mode);
              },
              view,
            }
          : null,
        text: view.actions.modeControl ? null : view.modeText,
      }}
      {...frameProps(data)}
      focusTargets={FOCUS_TARGETS}
      frame={frame}
      footer={(returnFocus) => (
        <EditorFooter
          readOnly={view.readOnly}
          ready={data.status === 'ready'}
          saving={data.saving}
          saveOff={data.loanWaits}
          cancelDisabled={data.writing || (data.mode === 'edit' && data.status === 'loading')}
          showAddAnother={data.mode === 'new'}
          {...footerActions(view, data)}
          returnFocus={returnFocus}
          taxConvert={data.taxConvert.button}
          {...(view.actions.copy
            ? {
                copy: {
                  currency: data.accountCurrency ?? '',
                  noTarget: data.copyTargets.length === 0,
                  onCopy: () => {
                    data.setCopyOpen(true);
                  },
                },
              }
            : {})}
        />
      )}
      dialogs={
        data.taxConvert.window !== null ? (
          <TaxConvertDialog data={data.taxConvert.window} />
        ) : (
          data.copyOpen &&
          data.accountCurrency !== undefined && (
            <CopyToAccountDialog
              targets={data.copyTargets}
              defaultId={data.defaultCopyTarget}
              currency={data.accountCurrency}
              saving={data.saving}
              waiting={data.copyWaiting}
              bookNameOf={data.copyBookNameOf}
              onCancel={() => {
                data.setCopyOpen(false);
              }}
              onCopy={data.copyTo}
            />
          )
        )
      }
    >
      {(slot) =>
        currency !== null && (
          <>
            <EditorNotices notices={data.notices} chips={data.chips} />
            <EntryCoreFields data={data} currency={currency} slot={slot} />
            <EntryExtraFields data={data} slot={slot} />
          </>
        )
      }
    </EditorFrame>
  );
}
