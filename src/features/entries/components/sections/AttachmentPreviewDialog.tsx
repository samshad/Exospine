import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';

import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { type Attachment, isDriveFileId } from '@/domain';

import { useOpenQuestion } from './use-open-question';

const PREVIEW_FAILED_TEXT = "This device can't preview this file.";

type PreviewState = { kind: 'loading' } | { kind: 'ready'; url: string } | { kind: 'error' };

export interface AttachmentPreviewDialogProps {
  /** The stored Attachment being previewed; null while closed. */
  attachment: Attachment | null;
  download: (driveFileId: string, signal: AbortSignal) => Promise<Blob | null>;
  onClose: () => void;
}

function AttachmentPreviewBody({
  attachment,
  download,
  onClose,
}: {
  attachment: Attachment;
  download: (driveFileId: string, signal: AbortSignal) => Promise<Blob | null>;
  onClose: () => void;
}) {
  const validId = isDriveFileId(attachment.driveFileId);
  const [state, setState] = useState<PreviewState>(() =>
    validId ? { kind: 'loading' } : { kind: 'error' },
  );
  const downloadRef = useRef(download);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    downloadRef.current = download;
  }, [download]);

  useEffect(() => {
    if (!validId) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    let active = true;
    let objectUrl: string | null = null;

    void downloadRef.current(attachment.driveFileId, controller.signal).then((blob) => {
      if (!active || controller.signal.aborted) return;
      if (blob === null) {
        setState({ kind: 'error' });
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setState({ kind: 'ready', url: objectUrl });
    });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl !== null) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };
  }, [attachment.driveFileId, validId]);

  function handleCancel(): void {
    controllerRef.current?.abort();
    onClose();
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle className="min-w-0 wrap-anywhere">{attachment.fileName}</DialogTitle>
      </DialogHeader>

      {state.kind === 'loading' && (
        <div aria-busy="true" className="h-48 w-full rounded-md bg-muted" />
      )}

      {state.kind === 'ready' && (
        <img
          src={state.url}
          alt={attachment.fileName}
          className="max-h-[70vh] w-full object-contain"
          onError={() => {
            setState((prev) => {
              if (prev.kind === 'ready') URL.revokeObjectURL(prev.url);
              return { kind: 'error' };
            });
          }}
        />
      )}

      {state.kind === 'error' && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            {PREVIEW_FAILED_TEXT}
          </p>
          {validId && (
            <a
              href={`https://drive.google.com/file/d/${attachment.driveFileId}/view`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${attachment.fileName}`}
              className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}
            >
              Open
            </a>
          )}
        </div>
      )}

      <DialogFooter>
        {state.kind === 'loading' && (
          <Button type="button" variant="outline" className="min-h-11" onClick={handleCancel}>
            Cancel
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** Dialog that downloads and previews a stored image Attachment from a blob URL. */
export function AttachmentPreviewDialog({
  attachment,
  download,
  onClose,
}: AttachmentPreviewDialogProps) {
  const open = attachment !== null;
  useOpenQuestion(open, onClose);

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {attachment !== null && (
        <AttachmentPreviewBody
          key={attachment.id}
          attachment={attachment}
          download={download}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
