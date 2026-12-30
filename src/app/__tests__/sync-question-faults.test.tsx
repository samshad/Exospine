/**
 * Plan §10 (QB2): a fault of an answer gives its text, changes no data on the Device and leaves the
 * question open, and the answer works afterwards.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../../db/repositories/device-preferences-repository';

import { deviceFiles, holdings } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { joinChoiceAfterRestore } from '../../db/__tests__/helpers/sync-scenarios';
import {
  type Box,
  boxOf,
  BRAKE,
  ERASED,
  JOIN,
  openBox,
  type OpenBox,
  REMOVED,
} from './helpers/sync-boxes';
import { removedWithNews } from './helpers/sync-notice-states';
import { type Answer, ANSWERS, reasons, startedAgainWithNews } from './helpers/sync-outcomes';
import { must, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const answerOf = (box: Box, name: string) =>
  must(ANSWERS.find((one) => one.box === box && one.name === name));

interface Fault {
  readonly fault: string;
  /** Null: the plan gives no text for a box; some message there must still say it. */
  readonly text: string | null;
  /** Another way to come to the same question. */
  readonly from?: Box;
  /** Sets the fault up; what it returns takes it away again. */
  readonly set: (held: OpenBox) => Promise<() => Promise<void>>;
}

const nothing = () => Promise.resolve();

const NO_SAFETY_BACKUP: Fault = {
  fault: 'the Safety Backup fails',
  text: "Couldn't save a Safety Backup, so nothing was changed.",
  set: ({ b }) => {
    b.net.failAt('create');
    return Promise.resolve(nothing);
  },
};

const BUSY: Fault = {
  fault: 'Drive is busy',
  text: null,
  set: () => {
    world.drive.failNext('list', 'busy');
    return Promise.resolve(nothing);
  },
};

const UNREACHED: Fault = {
  fault: 'Drive cannot be reached',
  text: null,
  set: () => {
    world.drive.failNext('list', 'failed');
    return Promise.resolve(nothing);
  },
};

const OFFLINE: Fault = {
  fault: 'the Device is offline',
  text: 'Google Drive is unavailable while offline',
  set: ({ b }) => {
    b.net.setOffline(true);
    return Promise.resolve(() => {
      b.net.setOffline(false);
      return Promise.resolve();
    });
  },
};

const STILL_SAVING: Fault = {
  fault: 'a save waits that cannot be stored',
  text: 'Exospine is still saving. Try again in a moment.',
  set: async ({ b }) => {
    const accept = b.disk.refuseWrites(/device_preferences/);
    await b.save('preference:held', [setDevicePreferenceStatement('syncDeviceName', 'x')]);
    return () => {
      accept();
      return Promise.resolve();
    };
  },
};

/** The other Device's file, the only one of this epoch, is spoilt or gone. */
const otherFile = () => must(deviceFiles(world.drive)[0]);

const DAMAGED: Fault = {
  fault: "the other Device's file is damaged",
  text: "Couldn't read the data of Study laptop. Open Exospine there to mend it.",
  set: async () => {
    const file = otherFile();
    const properties = { ...file.properties, deviceName: 'Study laptop' };
    await world.drive.update(file.id, properties, '{ not a file');
    return async () => {
      await world.drive.update(file.id, properties, file.text);
    };
  },
};

// APP FAULT: the box says it for a moment and closes; this Device's data is then uploaded and
// combined with the other one's, which is what "Replace" was chosen to avoid.
const MISSING: Fault = {
  fault: "the other Device's file is gone",
  text: "Couldn't find your data in Google Drive. Trying again soon.",
  // Only after a Restore does Drive say that data must be there (its epoch marker).
  from: { ...JOIN, setUp: joinChoiceAfterRestore },
  set: async () => {
    const file = otherFile();
    await world.drive.remove(file.id);
    return () => {
      world.drive.seed(file.name, file.text, file.properties);
      return Promise.resolve();
    };
  },
};

const DRIVE = [BUSY, UNREACHED, OFFLINE];
// The plan names the waiting save for Replace; the other answers that stop for it are held here too.
// "Start Again" is left out: no row of the plan says it waits for a save.
const ALL = [...DRIVE, STILL_SAVING];
const each = (box: Box, name: string, faults: readonly Fault[]) =>
  faults.map((fault) => ({ ...answerOf(box, name), ...fault, notice: box.notice }));

const CASES: readonly (Answer & Fault & { notice: string })[] = [
  ...each(JOIN, 'Combine', ALL),
  ...each(JOIN, 'Replace with my Drive data', [NO_SAFETY_BACKUP, DAMAGED, MISSING, ...ALL]),
  ...each(BRAKE, 'Apply', [NO_SAFETY_BACKUP, ...ALL]),
  ...each(BRAKE, 'Keep them', ALL),
  ...each(ERASED, 'Start Again', DRIVE),
  ...each(REMOVED, 'Start Again', DRIVE),
];

/** After a Sync run the question is still asked, and nothing on the Device has changed. */
async function stillAsked(held: OpenBox, notice: string, before: unknown) {
  await held.b.check();
  expect(await holdings(held.b)).toEqual(before);
  expect(held.b.status().notices.map((one) => one.kind)).toContain(notice);
}

async function answered(held: OpenBox, entry: Answer, copies: readonly unknown[]) {
  await waitFor(() => {
    expect(boxOf(entry.box)).not.toBeInTheDocument();
  }, SLOW);
  await held.b.quiet();
  await entry.outcome(held, world.drive, copies);
}

describe('§10 a fault of an answer', () => {
  it.each(CASES)('$notice "$name": $fault', async (entry) => {
    const held = await openBox(world, entry.from ?? entry.box);
    const { b, button, dialog, user } = held;
    const before = await holdings(b);
    const copies = reasons(world.drive);
    const mend = await entry.set(held);

    await user.click(button(entry.name));

    const said = await within(dialog).findByRole('alert', {}, SLOW);
    if (entry.text === null) expect(said.textContent.trim()).not.toBe('');
    else expect(said).toHaveTextContent(entry.text);
    for (const name of entry.box.choices) {
      await waitFor(() => {
        expect(button(name)).toBeEnabled();
      }, SLOW);
    }
    expect(boxOf(entry.box)).toBeInTheDocument();
    await mend();
    await stillAsked(held, entry.notice, before);

    await user.click(button(entry.name));

    await answered(held, entry, copies);
    expect(screen.queryByText(entry.box.asks)).not.toBeInTheDocument();
  });
});

// Plan §10: "Storage refuses the replace | Old data whole | ... or the notice stays open".
// A removed Device that has nothing new to take in writes nothing: give it something.
const WITH_NEWS = {
  box: { ...REMOVED, setUp: removedWithNews },
  outcome: startedAgainWithNews,
};
const REFUSED = ANSWERS.map((one) => ({
  ...one,
  ...(one.box === REMOVED ? WITH_NEWS : {}),
  notice: one.box.notice,
}));

describe('§10 storage refuses the write of an answer', () => {
  it.each(REFUSED)('$notice "$name": old data whole, still asked', async (entry) => {
    const held = await openBox(world, entry.box);
    const { b, button, user } = held;
    const before = await holdings(b);
    const copies = reasons(world.drive);
    b.disk.failWrite({ matching: /entries|sync_state/ });

    await user.click(button(entry.name));

    // A closed box is done too; the question itself is looked at next.
    await waitFor(() => {
      if (boxOf(entry.box)) {
        expect(button(entry.name)).not.toHaveAttribute('aria-disabled', 'true');
      }
    }, SLOW);
    await b.quiet();
    // Before another run, which may finish the work by itself: old data whole, still asked.
    expect(await holdings(b)).toEqual(before);
    expect(b.status().notices.map((one) => one.kind)).toContain(entry.notice);
    await stillAsked(held, entry.notice, before);

    await user.click(button(entry.name));

    await answered(held, entry, copies);
  });
});
