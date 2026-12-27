import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useKeptFocus } from '@/shared/hooks/use-kept-focus';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';
import { cn } from 'cn';
import { type ComponentProps, type ReactNode, type RefObject, useEffect, useRef } from 'react';

import { DiscardDialog } from './DiscardDialog';
import { KeptLine } from './KeptLine';

/** What an editor container hands its dialog: load status, write state and the actions. */
export interface EditorControls {
  readonly status: LoadStatus;
  readonly saving: boolean;
  readonly save: () => void;
  readonly cancel: () => void;
  readonly discard: Omit<ComponentProps<typeof DiscardDialog>, 'message' | 'returnFocus'>;
  /**
   * Given by an editor that waits for a kept save: then the fields are off, also during the
   * first try, and Cancel is on once it is kept.
   */
  readonly keptSave?: KeptState;
}

interface EditorDialogProps {
  title: string;
  /** Shown instead of the form when the item could not be opened. */
  loadFailed: string | null;
  closeLabel: string;
  /** Read-only: no Cancel / Save, just Close. */
  readOnly?: boolean;
  editor: EditorControls;
  /** A data condition that blocks Save, e.g. a note the form must clear first. */
  saveBlocked?: boolean;
  /** The submit button's words; "Save" unless the action has its own, such as "Pay". */
  submitLabel?: string;
  formRef: RefObject<HTMLFormElement | null>;
  /** Selector (inside the form) to focus when the last focused field is gone. */
  fallbackFocus: string;
  /** The Discard prompt's line; a dialog with no Discard prompt leaves it out. */
  discardMessage?: string;
  /** Rendered beside the dialog, e.g. a duplicate-name prompt. */
  extra?: ReactNode;
  /** Pinned to the left of the footer, e.g. a red Delete button; the footer wraps when narrow. */
  footerStart?: ReactNode;
  /** For a dialog opened without a trigger: puts the focus back on close. */
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>['onCloseAutoFocus'];
  /** Off: a press beside the dialog leaves it open; its buttons and Escape still close. */
  closeOnOutsidePress?: boolean;
  /** A dialog with a form takes no press from mouse or touch at first; the keyboard is immediate. */
  pressGuard?: boolean;
  children: ReactNode;
}

/** The shell of an editor: dialog, title, form with Cancel / Save, and the Discard prompt. */
export function EditorDialog({
  title,
  loadFailed,
  closeLabel,
  readOnly = false,
  editor,
  saveBlocked = false,
  submitLabel = 'Save',
  formRef,
  fallbackFocus,
  discardMessage,
  extra,
  footerStart,
  closeOnOutsidePress = true,
  pressGuard = false,
  onCloseAutoFocus,
  children,
}: EditorDialogProps) {
  const lastFocused = useRef<HTMLElement | null>(null);
  const cornerClose = loadFailed === null && !readOnly;

  const returnFocus = () => {
    const element = lastFocused.current;
    if (element?.isConnected) element.focus();
    else formRef.current?.querySelector<HTMLElement>(fallbackFocus)?.focus();
  };

  // A form that waits for a kept save holds the focus on the line that says why it is off.
  const keptLine = useKeptFocus(
    editor.keptSave !== undefined && editor.saving,
    editor.keptSave?.kept === true,
    returnFocus,
  );

  // A browser drops the focus of a disabled button on the page: give it back once a save ends.
  const wasSaving = useRef(editor.saving);
  useEffect(() => {
    const saveEnded = wasSaving.current && !editor.saving;
    wasSaving.current = editor.saving;
    if (saveEnded && (document.activeElement ?? document.body) === document.body) returnFocus();
  });

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) editor.cancel();
        }}
      >
        <DialogContent
          className={cn(
            'h-dvh max-w-full content-start overflow-y-auto rounded-none sm:h-auto sm:max-h-[90dvh] sm:max-w-[520px] sm:rounded-lg',
            // On the parts, not the dialog: `press-guard` would replace its entry animation.
            pressGuard && loadFailed === null && '*:press-guard',
          )}
          aria-describedby={undefined}
          onFocus={(event) => {
            // The line holds the focus only while the form is off: not a place to go back to.
            if (event.target !== keptLine.current) lastFocused.current = event.target;
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          onInteractOutside={(event) => {
            if (!closeOnOutsidePress) event.preventDefault();
          }}
          showCloseButton={cornerClose}
        >
          <DialogHeader>
            {/* Clear of the corner close; even on both sides where the title is centred. */}
            <DialogTitle className={cn('min-w-0 wrap-anywhere', cornerClose && 'px-4 sm:pl-0')}>
              {title}
            </DialogTitle>
          </DialogHeader>
          {loadFailed !== null ? (
            <div className="flex flex-col gap-4">
              <p>{loadFailed}</p>
              <DialogFooter>
                <Button type="button" onClick={editor.cancel}>
                  {closeLabel}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              ref={formRef}
              noValidate
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                editor.save();
              }}
            >
              {editor.keptSave === undefined ? (
                children
              ) : (
                <>
                  <fieldset
                    disabled={editor.saving}
                    // They look off only after a moment, so that a normal quick save does not blink.
                    // A disabled fieldset still lets a mouse press through, which opens a Select.
                    className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0 [&_:disabled]:pointer-events-none [&_:disabled]:transition-opacity [&_:disabled]:delay-200 [&_:disabled]:duration-0"
                  >
                    {children}
                  </fieldset>
                  <KeptLine {...editor.keptSave} ref={keptLine} />
                </>
              )}
              <DialogFooter className="sm:flex-wrap">
                {!readOnly && footerStart !== undefined && (
                  <div className="flex gap-2 sm:mr-auto">{footerStart}</div>
                )}
                {readOnly ? (
                  <Button type="button" onClick={editor.cancel}>
                    {closeLabel}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={editor.saving && editor.keptSave?.kept !== true}
                      onClick={editor.cancel}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={editor.saving || editor.status !== 'ready' || saveBlocked}
                    >
                      {submitLabel}
                    </Button>
                  </>
                )}
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      {extra}
      {discardMessage !== undefined && (
        <DiscardDialog {...editor.discard} message={discardMessage} returnFocus={returnFocus} />
      )}
    </>
  );
}
