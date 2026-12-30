/** What each answer of a question box leaves, on both Devices and in Drive (plan §10). */
import { waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import { removedFileName } from '@/domain/sync/drive-files';

import { entries, holdings, uploaded } from '../../../db/__tests__/helpers/sync-data';
import type { Device } from '../../../db/__tests__/helpers/sync-devices';
import { tieId } from '../../../db/__tests__/helpers/sync-replace-rows';
import { numberedItems, safetyFiles } from '../../../db/__tests__/helpers/sync-scenarios';
import type { FakeDrive } from '../../../db/testing/fake-drive';
import { type Box, boxOf, BRAKE, ERASED, JOIN, type OpenBox, REMOVED } from './sync-boxes';
import { must, SLOW } from './sync-screen';

/** Id to amount. */
export const money = async (device: Device) =>
  Object.fromEntries((await entries(device)).map((row) => [row.id, row.amount]));
export const inDrive = async (drive: FakeDrive, device: Device) =>
  Object.fromEntries((await uploaded(drive, device)).entries.map((row) => [row.id, row.amount]));
export const reasons = (drive: FakeDrive) =>
  safetyFiles(drive).map((file) => file.properties.reason);

const BOTH = { rent: 1100, tea: 1200 };
const ALL = numberedItems(22);
/** What is left of the 22 after 21 were deleted elsewhere. */
const LEFT = { e022: 1022 };

export interface Answer {
  box: Box;
  name: string;
  call: string;
  /** The whole outcome, on both Devices and in Drive. */
  /** `copies`: the reasons of the Safety Backups that were there before the press. */
  outcome: (held: OpenBox, drive: FakeDrive, copies: readonly unknown[]) => Promise<void>;
}

async function startedAgain({ b }: OpenBox, drive: FakeDrive) {
  expect(await money(b)).toEqual({ rent: 1200 });
  expect(await inDrive(drive, b)).toEqual({ rent: 1200 });
  const names = drive.files().map((file) => file.name);
  expect(names).not.toContain(removedFileName((await tieId(b)) ?? ''));
  expect(reasons(drive)).toEqual([]);
}

/** After a removal the other Device still has the same data, and its file stays in Drive. */
async function startedAgainAfterRemoval(held: OpenBox, drive: FakeDrive) {
  const a = must(held.a);
  await a.check();
  await startedAgain(held, drive);
  expect(await money(a)).toEqual({ rent: 1200 });
  expect(await inDrive(drive, a)).toEqual({ rent: 1200 });
}

/** Plan §10 Start Again: uploaded and merged, so both Devices and both files hold both Entries. */
export async function startedAgainWithNews(held: OpenBox, drive: FakeDrive) {
  const a = must(held.a);
  await a.check();
  const both = { rent: 1200, milk: 1300 };
  for (const device of [held.b, a]) {
    expect(await money(device)).toEqual(both);
    expect(await inDrive(drive, device)).toEqual(both);
  }
  const names = drive.files().map((file) => file.name);
  expect(names).not.toContain(removedFileName((await tieId(held.b)) ?? ''));
  expect(reasons(drive)).toEqual([]);
}

export const ANSWERS: readonly Answer[] = [
  {
    box: JOIN,
    name: 'Combine',
    call: 'combine',
    async outcome({ a, b }, drive) {
      await a?.check();
      expect(await money(b)).toEqual(BOTH);
      expect(await money(must(a))).toEqual(BOTH);
      expect(await inDrive(drive, b)).toEqual(BOTH);
      expect(reasons(drive)).toEqual([]);
    },
  },
  {
    box: JOIN,
    name: 'Replace with my Drive data',
    call: 'replace',
    async outcome({ a, b }, drive, copies) {
      await a?.check();
      expect(await money(b)).toEqual({ rent: 1100 });
      expect(await money(must(a))).toEqual({ rent: 1100 });
      // The discarded "tea" is not in this Device's file.
      expect(await inDrive(drive, b)).toEqual({ rent: 1100 });
      // Plan §10: Replace saves one Safety Backup; a Restore before it left its own.
      expect(reasons(drive)).toEqual([...copies, 'replace']);
    },
  },
  {
    box: BRAKE,
    name: 'Apply',
    call: 'applyDeletions',
    async outcome({ a, b }, drive) {
      await a?.check();
      expect(await money(b)).toEqual(LEFT);
      expect(await money(must(a))).toEqual(LEFT);
      expect(await inDrive(drive, b)).toEqual(LEFT);
      expect(reasons(drive)).toEqual(['brake']);
    },
  },
  {
    box: BRAKE,
    name: 'Keep them',
    call: 'keepItems',
    async outcome({ a, b }, drive) {
      await a?.check();
      expect(await money(b)).toEqual(ALL);
      expect(await money(must(a))).toEqual(ALL);
      expect(await inDrive(drive, b)).toEqual(ALL);
      expect(reasons(drive)).toEqual([]);
    },
  },
  { box: ERASED, name: 'Start Again', call: 'startAgain', outcome: startedAgain },
  { box: REMOVED, name: 'Start Again', call: 'startAgain', outcome: startedAgainAfterRemoval },
];

/** After a Sync run the question is still asked, and nothing on the Device has changed. */
export async function stillAsked(held: OpenBox, notice: string, before: unknown) {
  await held.b.check();
  expect(await holdings(held.b)).toEqual(before);
  expect(held.b.status().notices.map((one) => one.kind)).toContain(notice);
}

/** The answer is carried out: the box goes, and `entry`'s whole outcome holds. */
export async function answered(
  held: OpenBox,
  entry: Answer,
  drive: FakeDrive,
  copies: readonly unknown[],
) {
  await waitFor(() => {
    expect(boxOf(entry.box)).not.toBeInTheDocument();
  }, SLOW);
  await held.b.quiet();
  await entry.outcome(held, drive, copies);
}

/** Presses `name` and waits until it has answered; the box may close or stay. */
export async function pressedToTheEnd({ b, button, user }: OpenBox, box: Box, name: string) {
  await user.click(button(name));
  await waitFor(() => {
    if (boxOf(box)) expect(button(name)).not.toHaveAttribute('aria-disabled', 'true');
  }, SLOW);
  await b.quiet();
}
