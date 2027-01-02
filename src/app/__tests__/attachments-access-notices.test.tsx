/** Plan §5, the table of `attachmentAccess` on the editors: Sync notices, each brought about. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld, OTHER_PERSON, type World } from '../../db/__tests__/helpers/sync-devices';
import { removeDevice } from '../../db/__tests__/helpers/sync-replace-rows';
import { entryStatement } from '../../db/__tests__/helpers/sync-data';
import { noticeKinds } from '../../db/__tests__/helpers/sync-scenarios';
import { FAKE_REFRESH_ANSWER } from '../../db/testing/fake-login-port';
import {
  attachmentDevice,
  type Editor,
  endAttachments,
  openAttachments,
} from './helpers/attachment-screen';
import {
  EDITORS,
  ERASED,
  expectShut,
  expectUsable,
  JOIN_CHOICE,
  REMOVED,
  STORED,
  WRONG_ACCOUNT,
} from './helpers/attachment-t1';
import { seedNewerFile } from './helpers/sync-notice-states';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

type State = (on: World, editor: Editor) => ReturnType<typeof openAttachments>;

const wrongAccount: State = async (on, editor) => {
  const made = await attachmentDevice(on, editor, { stored: STORED });
  made.device.login.answerRefresh({
    status: 200,
    body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON },
  });
  return openAttachments(made, editor);
};

/** Another Device erases Drive while the editor is open. */
const erased: State = async (on, editor) => {
  const app = await openAttachments(on, editor, { stored: STORED });
  await expectUsable();
  const other = await on.device();
  await other.database.sync.eraseAll();
  await other.quiet();
  await app.device.check();
  return app;
};

const removed: State = async (on, editor) => {
  const app = await openAttachments(on, editor, { stored: STORED });
  await expectUsable();
  await removeDevice(on, app.device);
  await app.device.check();
  return app;
};

/** Another Device sent its data first, so this one is asked what to do with its own. */
const joinChoice: State = async (on, editor) => {
  await on.device({ seed: [entryStatement('rent')] });
  const made = await attachmentDevice(on, editor, { stored: STORED, connect: false });
  return openAttachments(made, editor);
};

describe.each(EDITORS)('Attachment access on the %s editor', (editor) => {
  it.each([
    ['wrong-account', wrongAccount, WRONG_ACCOUNT],
    ['erased', erased, ERASED],
    ['removed', removed, REMOVED],
    ['join-choice', joinChoice, JOIN_CHOICE],
  ] as const)('is shut with its reason under the notice %s', async (kind, state, reason) => {
    const app = await state(world, editor);

    await waitFor(() => {
      expect(noticeKinds(app.device)).toEqual([kind]);
    });
    await expectShut(reason);
  });

  it('is usable with no notice', async () => {
    const app = await openAttachments(world, editor, { stored: STORED });

    await expectUsable();
    expect(noticeKinds(app.device)).toEqual([]);
  });

  it('stays usable under a notice that does not block', async () => {
    const app = await openAttachments(world, editor, { stored: STORED });
    await seedNewerFile(world, app.device);

    await app.device.check();

    await waitFor(() => {
      expect(noticeKinds(app.device)).toEqual(['newer-version']);
    });
    await expectUsable();
  });
});
