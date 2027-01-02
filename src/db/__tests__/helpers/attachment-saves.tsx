/**
 * One signed-in Device whose saves carry Attachments (M5.5 build plan §6): the real save hooks and
 * `useLateLink`, mounted as in the open app, a fake Drive for the files, and storage that a test can
 * break through `app.device.disk`.
 *
 *   const app = await openSaves(world);
 *   const receipt = await app.upload('a.png');              // finished
 *   await app.saveNew(groceries(), { add: [receipt] });
 *   await app.settled();                                    // no upload is left
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { Entry, EntryId, ResolutionPlan } from '@/domain';
import { RESOLUTION_FIELDS, utcMillis } from '@/domain';

import { type FiledQuestionPort, FiledQuestionProvider } from '../../hooks/filed-question-port';
import { useSaveEntry } from '../../hooks/use-entries';
import type { AttachmentChange } from '../../hooks/with-attachments';
import { useLateLink } from '../../hooks/use-late-link';
import { useResolve, useUndoResolution } from '../../hooks/use-resolution-writes';
import { type TransferWrite, useSaveTransfer } from '../../hooks/use-transfer-writes';
import { getEntry } from '../../repositories/entries-repository';
import type { EntryEditFields } from '../../repositories/entry-columns';
import type { FakeAttachmentDrive } from '../../testing/fake-attachment-drive';
import { wrapperFor } from '../../testing/query-wrapper';
import { seedOf } from './attachment-saves-rows';
import type { DeviceOptions, World } from './sync-devices';
import { picked, storeOf, uploadDevice } from './sync-uploads';

interface OpenOptions extends DeviceOptions {
  /** A Drive for Attachments shared with another Device; a new one when absent. */
  files?: FakeAttachmentDrive;
  /** The question about a filed return; "yes" at once when absent. */
  ask?: FiledQuestionPort;
  /** False: nothing settles the uploads, as with no screen that mounts `useLateLink`. */
  lateLink?: boolean;
}

/** `seed` is stored before Sync starts, beside the Savings Account and the neighbour. */
export async function openSaves(
  world: World,
  {
    files,
    ask = () => Promise.resolve(true),
    lateLink = true,
    seed = [],
    ...rest
  }: OpenOptions = {},
) {
  const { device, drive } = await uploadDevice(world, { ...rest, seed: seedOf(seed) }, files);

  /** The hooks again on the Device as it is now: call it after `device.restart()`. */
  function mount() {
    const Inner = wrapperFor(device.database, device.queryClient);
    return renderHook(
      () => ({
        save: useSaveEntry(),
        transfer: useSaveTransfer(),
        resolve: useResolve(),
        undo: useUndoResolution(),
      }),
      {
        wrapper: ({ children }) => (
          <FiledQuestionProvider value={ask}>
            <Inner>{children}</Inner>
          </FiledQuestionProvider>
        ),
      },
    );
  }
  const mountLate = () =>
    renderHook(() => useLateLink(), { wrapper: wrapperFor(device.database, device.queryClient) });

  let hooks = mount();
  let late = lateLink ? mountLate() : null;

  /** Runs a press and gives its error, or null. A kept save rejects with "Not saved yet". */
  async function press(
    work: (current: ReturnType<typeof mount>['result']['current']) => Promise<unknown>,
  ) {
    let error: unknown = null;
    await act(async () => {
      try {
        await work(hooks.result.current);
      } catch (reason) {
        error = reason;
      }
    });
    return error;
  }

  const app = {
    device,
    drive,
    press,
    /** The messages on the screen, oldest first. */
    messages: () => (late?.result.current.messages ?? []).map(({ text }) => text),
    dismiss: (id: string) => {
      act(() => late?.result.current.dismiss(id));
    },
    messageIds: () => (late?.result.current.messages ?? []).map(({ id }) => id),
    mountLateLink: () => {
      late = mountLate();
    },
    remount: () => {
      hooks = mount();
      late = lateLink ? mountLate() : null;
    },
    /** Picks a file and keeps it as an open editor does. Returns its id at once. */
    pick(name: string) {
      const [upload] = storeOf(device).add([picked(name)]);
      if (!upload) throw new Error(`${name} was not taken`);
      const leave = storeOf(device).hold([upload.id]);
      return { id: upload.id, leave };
    },
    stateOf: (id: string) =>
      storeOf(device)
        .getUploads()
        .find((one) => one.id === id)?.state.kind,
    /** Picks a file and waits until it is in Drive. */
    async upload(name: string) {
      const { id } = app.pick(name);
      await waitFor(() => {
        expect(app.stateOf(id)).toBe('done');
      });
      return id;
    },
    saveNew: (entry: Entry, attachments?: Partial<AttachmentChange>) =>
      press(({ save }) =>
        save.mutateAsync({
          entry,
          learned: null,
          next: [],
          isNew: true,
          ...(attachments && { attachments: { add: [], remove: [], ...attachments } }),
        }),
      ),
    /** An edit as the form sends it: the changed fields, stamped now. */
    async saveEdit(id: string, change: Partial<Entry>, attachments?: Partial<AttachmentChange>) {
      const before = await getEntry(device.database.client, id as EntryId);
      if (!before) throw new Error(`no entry ${id}`);
      return press(({ save }) =>
        save.mutateAsync({
          entry: { ...before, ...change, updatedAt: utcMillis(Date.now()) },
          learned: null,
          next: [],
          isNew: false,
          fields: Object.keys(change) as unknown as EntryEditFields,
          seen: before.updatedAt,
          ...(attachments && { attachments: { add: [], remove: [], ...attachments } }),
        }),
      );
    },
    saveTransfer: (write: TransferWrite) => press(({ transfer }) => transfer.mutateAsync(write)),
    /** Mark paid or Skip from the open editor of `entryId`. */
    resolve: (plan: ResolutionPlan, entryId?: string, attachments?: Partial<AttachmentChange>) =>
      press(({ resolve }) =>
        resolve.mutateAsync({
          plans: [plan],
          fields: RESOLUTION_FIELDS,
          ...(attachments && {
            attachments: { add: [], remove: [], ...attachments, entryId: entryId as EntryId },
          }),
        }),
      ),
    /** Storage works again: everything that was kept is sent, as the 30 s retry does. */
    storageBack: () =>
      act(async () => {
        await device.database.tracker.flush();
      }),
    unsaved: () => device.database.tracker.getState().unsavedCount,
    /** Every upload is settled and nothing is unsaved. Gives up after 5 s. */
    settled: () =>
      waitFor(
        () => {
          expect(storeOf(device).getUploads()).toEqual([]);
          expect(app.unsaved()).toBe(0);
        },
        { timeout: 5000 },
      ),
  };
  return app;
}

export type Saves = Awaited<ReturnType<typeof openSaves>>;
