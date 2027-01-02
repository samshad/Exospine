import { useEffect, useRef, useState } from 'react';

import { LoadError } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  type Attachment,
  type AttachmentAccess,
  type Upload,
  accessReasonText,
  uploadFaultText,
} from '@/domain';
import { OFFLINE_TEXT } from '@/shared/lib/sync-texts';

import { AttachmentRow } from './AttachmentRow';
import { RemoveAttachmentDialog } from './RemoveAttachmentDialog';

const ATTACHMENTS_LOAD_FAILED_TEXT = 'Could not load attachments.';

function nextAnnouncement(prev: ReadonlyMap<string, string>, uploads: readonly Upload[]) {
  const states = new Map<string, string>();
  let message: string | null = null;
  for (const upload of uploads) {
    states.set(upload.id, upload.state.kind);
    const before = prev.get(upload.id);
    if (before === undefined || before === upload.state.kind) continue;
    if (upload.state.kind === 'done') message = `${upload.name} uploaded.`;
    else if (upload.state.kind === 'failed') {
      message = `${upload.name}: ${uploadFaultText(upload.state.fault)}`;
    }
  }
  return { states, message };
}

function shutReasonText(access: AttachmentAccess): string | null {
  if (access.add.kind !== 'shut' || access.add.reason === null) return null;
  return access.add.reason === 'offline' ? OFFLINE_TEXT : accessReasonText(access.add.reason);
}

export interface AttachmentsSectionProps {
  storedStatus: 'pending' | 'error' | 'ready';
  stored: readonly Attachment[];
  removedIds: readonly string[];
  entryUploads: readonly Upload[];
  editorUploads: readonly Upload[];
  access: AttachmentAccess;
  refusalText: string | null;
  onPickFiles: (files: FileList, isPhoto: boolean) => void;
  onRemoveUpload: (id: string) => void;
  onRemoveStored: (id: string) => void;
  onRetryUpload: (id: string) => void;
  onRetryLoad: () => void;
}

/** Pure View for the Attachments section under More options. */
export function AttachmentsSection(props: AttachmentsSectionProps) {
  const { storedStatus, stored, removedIds, entryUploads, editorUploads, access } = props;
  const sectionRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoButtonRef = useRef<HTMLButtonElement>(null);

  const [picking, setPicking] = useState(false);
  const [tookPhoto, setTookPhoto] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<Attachment | null>(null);
  const [nextFocus, setNextFocus] = useState<{ target: string | null; tick: number } | null>(null);

  const allUploads = [...entryUploads, ...editorUploads];
  const stateKey = allUploads.map((upload) => `${upload.id}:${upload.state.kind}`).join('|');
  const [live, setLive] = useState<{
    key: string;
    states: ReadonlyMap<string, string>;
    message: string;
  }>(() => ({
    key: stateKey,
    states: new Map(allUploads.map((upload) => [upload.id, upload.state.kind])),
    message: '',
  }));

  if (live.key !== stateKey) {
    const result = nextAnnouncement(live.states, allUploads);
    setLive({ key: stateKey, states: result.states, message: result.message ?? live.message });
  }

  useEffect(() => {
    if (nextFocus === null) return;
    const root = sectionRef.current;
    if (root === null) return;
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-attachment-remove]')];
    const targetBtn =
      nextFocus.target === null
        ? undefined
        : buttons.find((button) => button.dataset.attachmentRemove === nextFocus.target);
    (targetBtn ?? root.querySelector<HTMLButtonElement>('#entry-add-attachment'))?.focus();
  }, [nextFocus]);

  const removedSet = new Set(removedIds);
  const visibleStored = stored.filter((row) => !removedSet.has(row.id));
  const canRemoveStored = access.remove.kind === 'yes';
  const addShutReason = shutReasonText(access);

  function scheduleFocusAfterRemove(id: string): void {
    const buttons = [
      ...(sectionRef.current?.querySelectorAll<HTMLButtonElement>('[data-attachment-remove]') ??
        []),
    ];
    const index = buttons.findIndex((button) => button.dataset.attachmentRemove === id);
    const next = buttons[index + 1]?.dataset.attachmentRemove ?? null;
    setNextFocus((prev) => ({ target: next, tick: (prev?.tick ?? 0) + 1 }));
  }

  function handleConfirmRemoveStored(): void {
    if (pendingRemove === null) return;
    const id = pendingRemove.id;
    setPendingRemove(null);
    scheduleFocusAfterRemove(id);
    props.onRemoveStored(id);
  }

  function handleRemoveUpload(id: string): void {
    scheduleFocusAfterRemove(id);
    props.onRemoveUpload(id);
  }

  const canAddNow = access.add.kind === 'yes' && storedStatus !== 'pending';

  return (
    <div ref={sectionRef} className="space-y-3">
      <h3 className="text-sm font-medium">Attachments</h3>

      {storedStatus === 'pending' && (
        <div aria-busy="true" className="space-y-2">
          <div className="h-11 rounded-md bg-muted" />
          <div className="h-11 rounded-md bg-muted" />
        </div>
      )}

      {storedStatus === 'error' && (
        <LoadError message={ATTACHMENTS_LOAD_FAILED_TEXT} onRetry={props.onRetryLoad} />
      )}

      {storedStatus !== 'pending' && (visibleStored.length > 0 || allUploads.length > 0) && (
        <ul className="space-y-2">
          {visibleStored.map((attachment) => (
            <AttachmentRow
              key={attachment.id}
              kind="stored"
              attachment={attachment}
              canRemove={canRemoveStored}
              onRemove={() => {
                setPendingRemove(attachment);
              }}
            />
          ))}
          {allUploads.map((upload) => (
            <AttachmentRow
              key={upload.id}
              kind="upload"
              upload={upload}
              onRetry={props.onRetryUpload}
              onRemove={handleRemoveUpload}
            />
          ))}
        </ul>
      )}

      {props.refusalText !== null && (
        <p role="alert" className="text-sm text-destructive">
          {props.refusalText}
        </p>
      )}

      {access.add.kind !== 'hidden' && (
        <div className="space-y-2">
          {canAddNow && picking ? (
            <div className="flex flex-wrap gap-2">
              <Button
                ref={photoButtonRef}
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => photoInputRef.current?.click()}
              >
                {tookPhoto ? 'Take another photo' : 'Photo'}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => fileInputRef.current?.click()}
              >
                File
              </Button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(event) => {
                  const files = event.target.files;
                  if (files !== null && files.length > 0) {
                    props.onPickFiles(files, true);
                    setTookPhoto(true);
                    photoButtonRef.current?.focus();
                  }
                  event.target.value = '';
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf,.heic,.heif"
                multiple
                className="sr-only"
                onChange={(event) => {
                  const files = event.target.files;
                  if (files !== null && files.length > 0) props.onPickFiles(files, false);
                  event.target.value = '';
                }}
              />
            </div>
          ) : (
            <>
              <Button
                id="entry-add-attachment"
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={!canAddNow}
                onClick={() => {
                  if (canAddNow) setPicking(true);
                }}
              >
                Add attachment
              </Button>
              {!canAddNow && addShutReason !== null && (
                <p className="text-sm text-muted-foreground">{addShutReason}</p>
              )}
            </>
          )}
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {live.message}
      </div>

      <RemoveAttachmentDialog
        fileName={pendingRemove?.fileName ?? null}
        onCancel={() => {
          setPendingRemove(null);
        }}
        onConfirm={handleConfirmRemoveStored}
      />
    </div>
  );
}
