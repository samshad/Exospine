import { DiscardDialog } from '@/components/domain';
import { KeptLine } from '@/components/domain/KeptLine';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { useKeptFocus } from '@/shared/hooks/use-kept-focus';
import type { KeptState } from '@/shared/lib/kept-state';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { EntryFocusKey } from '../model/entry-editor-data';
import type { EditorView } from '../model/entry-editor-mode';
import type { SectionId, SectionSlot } from '../model/sections/section-model';
import type { TransferFocusKey } from '../model/transfer-editor-data';
import { EditorBanner } from './EditorBanner';
import { EditorModeTabs, type EditorModeTabsProps } from './EditorModeTabs';
import { EntryDialogShell } from './EntryDialogShell';
import { SectionQuestionDialog } from './SectionQuestionDialog';
import type { EditorSectionFrame } from './sections/section-view';

interface EditorFrameProps {
  title: string;
  /** The Entry could not be opened: the frame shows the one way out instead of the form. */
  loadFailed?: boolean;
  cancel: () => void;
  /** The lists and the currency are known: the banner, the mode row and the fields show. */
  ready: boolean;
  view: EditorView;
  /** The mode row: the tabs, else the fixed text, else nothing. */
  mode: { tabs: EditorModeTabsProps | null; text: string | null };
  focusRequest: { field: EntryFocusKey | TransferFocusKey | SectionId; tick: number } | null;
  /** Core field key to the selector of its focus target (the View owns its markup). */
  focusTargets: Readonly<Record<string, string>>;
  frame: EditorSectionFrame;
  /** The fields are off: a save is on its way or kept. */
  off: boolean;
  /** While a save is kept, a line above the footer says why. */
  kept: KeptState;
  save: () => void;
  children: (slot: (name: SectionSlot) => ReactNode) => ReactNode;
  footer: (returnFocus: () => void) => ReactNode;
  discard: { open: boolean; saving: boolean; keepEditing: () => void; discard: () => void };
  /** Dialogs the View opens itself (Copy to account). */
  dialogs?: ReactNode;
}

/** Draws the View's footer with the frame's `returnFocus`, which reads a ref only when called later. */
function Footer({
  render,
  returnFocus,
}: {
  render: (returnFocus: () => void) => ReactNode;
  returnFocus: () => void;
}) {
  return render(returnFocus);
}

/** Focuses the first control in the box that Tab reaches. */
function focusFirstTabStop(box: HTMLElement): void {
  for (const element of box.querySelectorAll<HTMLElement>('*')) {
    // The chosen tab counts too: the tabs get their `tabIndex` one render later.
    const skipped = element.tabIndex < 0 && !element.matches('[role="tab"][aria-selected="true"]');
    if (skipped || element.matches(':disabled')) continue;
    element.focus();
    // A hidden control does not take the focus.
    if (box.contains(document.activeElement)) return;
  }
}

/** The editor dialog both forms share: banner, mode row, section slots, footer and the dialogs. */
export function EditorFrame({
  title,
  loadFailed = false,
  cancel,
  ready,
  view,
  mode,
  focusRequest,
  focusTargets,
  frame,
  off,
  kept,
  save,
  children,
  footer,
  discard,
  dialogs,
}: EditorFrameProps) {
  const formRef = useRef<HTMLFormElement>(null);
  // The editor control that last had focus, so "Keep Editing" can hand it back.
  const lastFocused = useRef<HTMLElement | null>(null);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  // Opened without fields, the dialog puts its first focus on the footer.
  const awaitsFields = useRef(!ready);
  const firstFocused = useRef<HTMLElement | null>(null);
  const focusMoved = useRef(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openedFor, setOpenedFor] = useState(0);

  const moreSections = frame.sections.moreOptions;
  const targetOf = (field: string): string | undefined =>
    focusTargets[field] ??
    Object.values(frame.sections)
      .flat()
      .find((s) => s.id === field)?.focusTarget;
  // A focus request for a section under More options opens it first.
  if (
    focusRequest !== null &&
    focusRequest.tick !== openedFor &&
    moreSections.some((s) => s.id === focusRequest.field)
  ) {
    setOpenedFor(focusRequest.tick);
    setMoreOpen(true);
  }

  const requested = focusRequest === null ? undefined : targetOf(focusRequest.field);
  const amountTarget = targetOf('amount');
  const returnFocus = () => {
    const element = lastFocused.current;
    if (element?.isConnected) element.focus();
    else if (amountTarget !== undefined) {
      formRef.current?.querySelector<HTMLElement>(amountTarget)?.focus();
    }
  };
  // Before the focus request below, which decides when both come at once.
  const keptLine = useKeptFocus(off, kept.kept, returnFocus);
  // The fields came late: they take the focus, unless the person has moved it or a save holds it.
  // Also before the focus request below.
  useEffect(() => {
    if (!ready || !awaitsFields.current) return;
    awaitsFields.current = false;
    if (off || focusMoved.current || document.activeElement === keptLine.current) return;
    if (fieldsRef.current === null) return;
    // An Enter held since the opening presses nothing.
    spendHeldKeys();
    focusFirstTabStop(fieldsRef.current);
  }, [ready, off, keptLine]);
  // Once per request: a section's target changes back when its error clears, while the person types.
  const focusedFor = useRef(0);
  // A field that is off cannot take the focus, so the request waits until it is on.
  useEffect(() => {
    if (off || !ready) return;
    if (focusRequest && requested !== undefined && focusRequest.tick !== focusedFor.current) {
      focusedFor.current = focusRequest.tick;
      spendHeldKeys();
      formRef.current?.querySelector<HTMLElement>(requested)?.focus();
    }
  }, [focusRequest, requested, off, ready]);

  const slot = (name: SectionSlot): ReactNode =>
    frame.sections[name].map((s) => <s.View key={s.id} {...s.props} />);

  return (
    <>
      <EntryDialogShell
        title={title}
        onCancel={cancel}
        onFocusInside={(target) => {
          if (target !== keptLine.current) lastFocused.current = target;
          firstFocused.current ??= target;
          if (target !== firstFocused.current) focusMoved.current = true;
        }}
        // Opened locked: a screen reader does not announce a line that was there from the start.
        onOpenAutoFocus={(event) => {
          // Fields still to come: an Enter held since the opening presses no button meanwhile.
          if (!ready) spendHeldKeys();
          if (!kept.kept || keptLine.current === null) return;
          event.preventDefault();
          keptLine.current.focus();
        }}
        // On a load failure the footer "Close" is the one way out, so no second "Close" corner button.
        showCloseButton={!loadFailed}
      >
        {loadFailed ? (
          <div className="flex flex-col gap-4">
            <p>Could not open the entry. Try again.</p>
            <DialogFooter>
              <Button type="button" onClick={cancel}>
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            ref={formRef}
            id="entry-editor-form"
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            {ready && (
              <fieldset
                ref={fieldsRef}
                disabled={off}
                // Fields look off only after a moment, so that a normal quick save does not blink.
                className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0 [&_:disabled]:transition-opacity [&_:disabled]:delay-200 [&_:disabled]:duration-0"
              >
                <EditorBanner view={view} />
                {mode.tabs ? (
                  <EditorModeTabs {...mode.tabs} />
                ) : (
                  mode.text !== null && <p className="text-sm font-medium">{mode.text}</p>
                )}
                {slot('context')}
                {children(slot)}
                {moreSections.length > 0 && (
                  <div className="space-y-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-expanded={moreOpen}
                      onClick={() => {
                        setMoreOpen(!moreOpen);
                      }}
                    >
                      More options
                    </Button>
                    {!moreOpen &&
                      moreSections.map(
                        (s) =>
                          s.summary !== null && (
                            <p key={s.id} className="truncate text-sm text-muted-foreground">
                              {s.summary}
                            </p>
                          ),
                      )}
                    {moreOpen && <div className="space-y-1.5">{slot('moreOptions')}</div>}
                  </div>
                )}
                {slot('beforeFooter')}
              </fieldset>
            )}
            <KeptLine {...kept} ref={keptLine} />
            <Footer render={footer} returnFocus={returnFocus} />
          </form>
        )}
      </EntryDialogShell>
      <DiscardDialog
        {...discard}
        message="You have unsaved changes in this entry."
        returnFocus={returnFocus}
      />
      <SectionQuestionDialog question={frame.question} returnFocus={returnFocus} />
      {dialogs}
    </>
  );
}
