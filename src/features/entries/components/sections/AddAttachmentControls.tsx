import { type RefObject, useRef } from 'react';

import { Button } from '@/components/ui/button';

export interface AddAttachmentControlsProps {
  canAddNow: boolean;
  picking: boolean;
  tookPhoto: boolean;
  shutReason: string | null;
  photoButtonRef: RefObject<HTMLButtonElement | null>;
  onStartPicking: () => void;
  onPickFiles: (files: FileList, isPhoto: boolean) => void;
  onTookPhoto: () => void;
}

/** Add attachment trigger and photo/file picker controls. */
export function AddAttachmentControls(props: AddAttachmentControlsProps) {
  const { canAddNow, picking, tookPhoto, shutReason, photoButtonRef } = props;
  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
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
                props.onTookPhoto();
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
              if (canAddNow) props.onStartPicking();
            }}
          >
            Add attachment
          </Button>
          {!canAddNow && shutReason !== null && (
            <p className="text-sm text-muted-foreground">{shutReason}</p>
          )}
        </>
      )}
    </div>
  );
}
