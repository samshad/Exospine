/** Who has a say over an upload: the editors that hold it and the saves that claim it. */
import type { Upload } from '@/domain/attachments/upload';
import type { EntryId } from '@/domain/entries/entry';

import type { UploadItem } from './attachment-sending';

/** How long a picked file that no editor holds is kept. */
const UNHELD_MS = 2000;

/** A save that names uploads. It ends once, by one of the two. */
export interface UploadClaim {
  landed(): void;
  refused(): void;
}

export interface OwnershipDeps {
  readonly items: ReadonlyMap<string, UploadItem>;
  readonly change: (item: UploadItem, patch: Partial<Upload>) => void;
  readonly commit: () => void;
  readonly discard: (id: string) => void;
}

export function createOwnership({ items, change, commit, discard }: OwnershipDeps) {
  /** Starts the time after which an upload that nobody holds or claims is discarded. */
  function arm(item: UploadItem) {
    clearTimeout(item.lapse);
    if (item.upload.owner.kind !== 'editor' || item.claims > 0 || item.leases > 0) return;
    item.lapse = setTimeout(() => {
      discard(item.upload.id);
    }, UNHELD_MS);
  }

  /** The uploads of these ids that are in the store, each once. */
  const found = (ids: readonly string[]) => [...new Set(ids)].flatMap((id) => items.get(id) ?? []);
  const kept = (item: UploadItem) => items.get(item.upload.id) === item;

  function hold(ids: readonly string[]): () => void {
    const held = found(ids);
    for (const item of held) {
      item.leases += 1;
      clearTimeout(item.lapse);
    }
    let given = false;
    return () => {
      if (given) return;
      given = true;
      for (const item of held.filter(kept)) {
        item.leases -= 1;
        arm(item);
      }
    };
  }

  function claim(ids: readonly string[], entryId: EntryId): UploadClaim {
    const claimed = found(ids).filter(({ upload }) => upload.owner.kind !== 'entry');
    for (const item of claimed) {
      item.claims += 1;
      clearTimeout(item.lapse);
      change(item, { owner: { kind: 'saving', entryId } });
    }
    commit();
    let ended = false;
    const end = (landed: boolean) => {
      if (ended) return;
      ended = true;
      for (const item of claimed.filter(kept)) {
        item.claims -= 1;
        if (item.upload.owner.kind === 'entry') {
          // Told although nothing else changed: the end of the last claim is waited for.
          if (item.claims === 0) change(item, {});
          continue;
        }
        if (landed) change(item, { owner: { kind: 'entry', entryId } });
        else if (item.claims === 0) {
          change(item, { owner: { kind: 'editor' } });
          arm(item);
        }
      }
      commit();
    };
    return {
      landed: () => {
        end(true);
      },
      refused: () => {
        end(false);
      },
    };
  }

  return { arm, hold, claim };
}
