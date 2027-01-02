import { FileText, Image } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { Attachment, Upload } from '@/domain';
import { uploadFaultText } from '@/domain';

import { formatAttachmentSize } from '../../model/sections/attachments';

function uploadPercent(sent: number, size: number): number {
  if (size <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((sent / size) * 100)));
}

function RowMeta({ mediaType, name, size }: { mediaType: string; name: string; size: number }) {
  const Icon = mediaType.startsWith('image/') ? Image : FileText;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="min-w-0 text-sm font-medium wrap-anywhere">{name}</p>
        <p className="text-xs text-muted-foreground">{formatAttachmentSize(size)}</p>
      </div>
    </div>
  );
}

function RemoveButton({
  id,
  name,
  onRemove,
}: {
  id: string;
  name: string;
  onRemove: (id: string) => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11"
      aria-label={`Remove ${name}`}
      data-attachment-remove={id}
      onClick={() => {
        onRemove(id);
      }}
    >
      Remove
    </Button>
  );
}

export type AttachmentRowProps =
  | {
      kind: 'stored';
      attachment: Attachment;
      canRemove: boolean;
      onRemove: (id: string) => void;
    }
  | {
      kind: 'upload';
      upload: Upload;
      onRetry: (id: string) => void;
      onRemove: (id: string) => void;
    };

/** One stored Attachment row or one in-flight/failed Upload row. */
export function AttachmentRow(props: AttachmentRowProps) {
  if (props.kind === 'stored') {
    const { attachment, canRemove, onRemove } = props;
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
        <RowMeta
          mediaType={attachment.mediaType}
          name={attachment.fileName}
          size={attachment.size}
        />
        {canRemove && (
          <div className="flex flex-wrap items-center gap-2">
            <RemoveButton id={attachment.id} name={attachment.fileName} onRemove={onRemove} />
          </div>
        )}
      </li>
    );
  }

  const { upload, onRetry, onRemove } = props;
  const isEditorUpload = upload.owner.kind === 'editor';
  const pct = uploadPercent(upload.sent, upload.size);
  const active = upload.state.kind === 'waiting' || upload.state.kind === 'sending';
  const failed = upload.state.kind === 'failed' ? upload.state.fault : null;

  return (
    <li className="flex flex-col gap-2 rounded-md border p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RowMeta mediaType={upload.mediaType} name={upload.name} size={upload.size} />
        {isEditorUpload && (
          <div className="flex flex-wrap items-center gap-2">
            {failed !== null && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  onRetry(upload.id);
                }}
              >
                Try again
              </Button>
            )}
            <RemoveButton id={upload.id} name={upload.name} onRemove={onRemove} />
          </div>
        )}
      </div>
      {active && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={upload.name}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full bg-primary" style={{ width: `${String(pct)}%` }} />
        </div>
      )}
      {failed !== null && (
        <p role="alert" className="text-sm text-destructive">
          {uploadFaultText(failed)}
        </p>
      )}
    </li>
  );
}
