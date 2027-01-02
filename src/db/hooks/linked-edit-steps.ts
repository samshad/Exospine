import { type Entry, type LoanWriteRequest, nextStamp, type UtcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import type { ReadClient } from '../client/db-client';
import { readEdited } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import type { LoanActionEnv } from '../repositories/loan-action-core';
import {
  type LinkedEdit,
  linkedEditFields,
  saveLinkedEdit,
} from '../repositories/loan-write-request';
import { newEntryId } from './new-entry-id';
import { noteOwnWrite, ownPressBetween } from './own-entry-writes';
import { planIfNotLanded } from './plan-if-not-landed';

/** An edit of a stored Entry linked to a Loan. */
export interface SentEdit {
  readonly request: LoanWriteRequest;
  readonly fields: EntryEditFields;
  /** The stamp of the row that the person saw; without it, the one of the first plan. */
  readonly seen: UtcMillis | undefined;
  readonly press: number;
}

/** What became of an edit that was sent. `replaced`: a later press of this page wrote the row instead. */
type Became = 'landed' | 'held-back' | 'replaced' | 'unknown';

/** The plan of one edit and the check after its write; both know the row that its last plan rests on. */
export function linkedEditSteps({ request, fields, seen, press }: SentEdit) {
  let first = seen;
  let base: UtcMillis | null = null;
  // What the last plan writes: the check after the write compares these.
  let writes = fields;
  // The row that the last plan writes.
  let written: Entry | undefined;

  const save = async (
    client: ReadClient,
    linked: Pick<LinkedEdit, 'entry' | 'next' | 'learned'>,
    env: LoanActionEnv,
  ) => {
    const { entry } = linked;
    const restsOn = (stored: Entry): boolean => {
      const stamp = stored.updatedAt;
      first ??= stamp;
      const own = { from: first, to: stamp, press };
      // An earlier edit of this page is the person's own work, not somebody else's; a later one stands.
      const other = stamp === first ? press : ownPressBetween(client, entry.id, own);
      if (other === null || other > press) return false;
      base = stamp;
      writes = linkedEditFields(request, stored, entry, fields);
      noteOwnWrite(client, entry.id, { press, base, stamp: nextStamp(entry.updatedAt, stamp) });
      return true;
    };
    const outcome = await saveLinkedEdit(client, { ...linked, request, fields, restsOn }, env);
    if (outcome.ok) written = outcome.value.created[0] ?? written;
    return outcome;
  };

  async function became(client: ReadClient, written: Entry): Promise<Became> {
    const now = await readEdited(client, written, writes);
    // Deleted since: the next plan finds it gone, and it stays so.
    if (now === null || base === null || now.stamp === base) return 'held-back';
    if (now.holds) return 'landed';
    const to = now.stamp;
    const onTop = { from: written.updatedAt, to, press };
    if (to !== written.updatedAt && ownPressBetween(client, written.id, onTop) !== null)
      return 'landed';
    const other = ownPressBetween(client, written.id, { from: base, to, press });
    if (other === null) return 'unknown';
    return other < press ? 'held-back' : 'replaced';
  }

  const ifNotLanded: typeof planIfNotLanded = async (client, undo, sent, tools, plan) => {
    const [written] = sent.created;
    if (written === undefined) return null;
    const what = await tools.again(() => became(client, written));
    if (what === 'unknown') throw new UncheckedSaveError(new Error('The Entry was changed since.'));
    if (what === 'replaced') return 'not-recorded';
    // A landed edit gives the others on its Loan one plan more, each edit of a row its own.
    const one = { ...undo, created: [{ id: newEntryId(), updatedAt: written.updatedAt }] };
    return planIfNotLanded(client, one, sent, tools, plan, () =>
      Promise.resolve(what === 'landed'),
    );
  };

  /** Whether this very edit is stored; false before its first plan. Rejects when the read fails. */
  const landed = async (client: ReadClient) =>
    written !== undefined && (await became(client, written)) === 'landed';

  return { save, ifNotLanded, landed };
}
