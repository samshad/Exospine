/** A Drive whose uploads end one at a time, on the test's word, and ways to follow the uploads. */
import { expect } from 'vitest';

import { createFakeAttachmentDrive } from '../../testing/fake-attachment-drive';
import { type Device, tick } from './sync-devices';
import { picked, storeOf } from './sync-uploads';

export function gatedDrive() {
  const drive = createFakeAttachmentDrive();
  const send = drive.upload.bind(drive);
  /** The name of each file, each time the app began to send it. */
  const started: string[] = [];
  const gates = new Map<string, () => void>();

  drive.upload = async (file, onProgress, signal) => {
    started.push(file.name);
    await new Promise<void>((open) => {
      // A real Drive answers a request that was aborted before it was made.
      if (signal.aborted) {
        open();
        return;
      }
      gates.set(file.name, open);
      signal.addEventListener('abort', () => {
        open();
      });
    });
    return send(file, onProgress, signal);
  };

  /** Lets Drive answer for this file; a fault planned on the fake hits it. */
  async function end(name: string) {
    for (let turn = 0; turn < 300 && !gates.has(name); turn += 1) await tick();
    const open = gates.get(name);
    if (!open) throw new Error(`${name} is not being sent`);
    gates.delete(name);
    open();
  }

  /** `sending` shows before the bytes leave: this waits until Drive has been asked to take them. */
  async function untilStarted(...names: string[]) {
    for (let turn = 0; turn < 300 && started.length < names.length; turn += 1) await tick();
    expect(started).toEqual(names);
  }

  /** Lets Drive answer for every file still held. */
  function endAll() {
    for (const open of gates.values()) open();
    gates.clear();
  }

  return { drive, started, end, untilStarted, endAll };
}

/** Picks the files as one pick and keeps them, as an open editor does. */
export function addHeld(device: Device, ...names: string[]) {
  const uploads = storeOf(device).add(names.map((name) => picked(name)));
  storeOf(device).hold(uploads.map((upload) => upload.id));
  return uploads;
}

export const uploadNamed = (device: Device, name: string) => {
  const found = storeOf(device)
    .getUploads()
    .find((upload) => upload.name === name);
  if (!found) throw new Error(`${name} is not on the list`);
  return found;
};

/** What each file is, by name, whatever the order of the list: `failed full`. */
export const stateByName = (device: Device) =>
  Object.fromEntries(
    storeOf(device)
      .getUploads()
      .map(({ name, state }) => [
        name,
        state.kind === 'failed' ? `failed ${state.fault}` : state.kind,
      ]),
  );

/** Waits in real time, also under fake timers. */
export async function untilStates(device: Device, wanted: Record<string, string>) {
  const target = (states: Record<string, string>) => JSON.stringify(Object.entries(states).sort());
  for (let turn = 0; turn < 300 && target(stateByName(device)) !== target(wanted); turn += 1) {
    await tick();
  }
  expect(stateByName(device)).toEqual(wanted);
}

/** Long enough for an upload that is free to start, or to end, to have done so. */
export const aWhile = () => tick(200);
