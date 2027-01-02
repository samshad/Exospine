/** Who has a say over an upload: the editors that hold it and the saves that claim it. */
import type { Upload } from '@/domain/attachments/upload';
import type { EntryId } from '@/domain/entries/entry';
import { deviceNow } from '@/shared/lib/device-clock';

import type { UploadItem } from './attachment-sending';

/** How long a picked file that no editor holds is kept. */
const UNHELD_MS = 2000;

/** A save that names uploads. It ends once, by one of the two. */
export interface UploadClaim {
  landed(): void;
  /** `tell`: the form may be gone, so say so if the upload is then discarded unheld. */
  refused(tell?: boolean): void;
}

export interface OwnershipDeps {
  readonly items: ReadonlyMap<string, UploadItem>;
  readonly change: (item: UploadItem, patch: Partial<Upload>) => void;
  readonly commit: () => void;
  readonly discard: (id: string) => void;
}

/** What of the ownership the store gives out. */
export interface Ownership {
  /** A lease: while one is out, the uploads are kept. Returns the way to give it back. */
  hold(ids: readonly string[]): () => void;
  claim(ids: readonly string[], entryId: EntryId): UploadClaim;
  /** Ids discarded unheld after a refusal the person has to hear of; each is given once. */
  takeUntold(): readonly string[];
}

export function createOwnership({ items, change, commit, discard }: OwnershipDeps) {
  let untold: string[] = [];

  /** Starts the time after which an upload that nobody holds or claims is discarded. */
  function arm(item: UploadItem) {
    clearTimeout(item.lapse);
    if (item.upload.owner.kind !== 'editor' || item.claims > 0 || item.leases > 0) return;
    item.lapse = setTimeout(() => {
      if (item.refusedAt !== undefined) untold.push(item.upload.id);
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
        // Held for longer than that after a refusal: the person had the form, with the upload.
        const { leases, refusedAt } = item;
        if (leases === 0 && refusedAt !== undefined && deviceNow() - refusedAt > UNHELD_MS) {
          item.refusedAt = undefined;
        }
        arm(item);
      }
    };
  }

  function claim(ids: readonly string[], entryId: EntryId): UploadClaim {
    const claimed = found(ids).filter(({ upload }) => upload.owner.kind !== 'entry');
    for (const item of claimed) {
      item.claims += 1;
      item.refusedAt = undefined;
      clearTimeout(item.lapse);
      change(item, { owner: { kind: 'saving', entryId } });
    }
    commit();
    let ended = false;
    const end = (landed: boolean, tell = false) => {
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
          if (tell) item.refusedAt = deviceNow();
          arm(item);
        }
      }
      commit();
    };
    return {
      landed: () => {
        end(true);
      },
      refused: (tell) => {
        end(false, tell);
      },
    };
  }

  function takeUntold(): readonly string[] {
    const ids = untold;
    untold = [];
    return ids;
  }

  return { arm, hold, claim, takeUntold };
}
