/** Plan §5, the table of `attachmentAccess` on the editors: connection, session, sign-in, tie. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld, OTHER_PERSON } from '../../db/__tests__/helpers/sync-devices';
import { noticeKinds } from '../../db/__tests__/helpers/sync-scenarios';
import { FAKE_REFRESH_ANSWER } from '../../db/testing/fake-login-port';
import { attachmentDevice, endAttachments, openAttachments } from './helpers/attachment-screen';
import {
  EDITORS,
  expectShut,
  expectUsable,
  OFFLINE,
  openWhileSessionIsRead,
  PATHS,
  SIGN_IN,
  STORED,
  WRONG_ACCOUNT,
} from './helpers/attachment-t1';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

describe.each(EDITORS)('Attachment access on the %s editor', (editor) => {
  it('is shut while offline, and usable again once back online', async () => {
    const app = await openAttachments(world, editor, { stored: STORED });
    await expectUsable();

    app.goOffline();
    await expectShut(OFFLINE);

    app.goOnline();
    await expectUsable();
  });

  it('reads the offline text first when a notice blocks too', async () => {
    const made = await attachmentDevice(world, editor, { stored: STORED });
    made.device.login.answerRefresh({
      status: 200,
      body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON },
    });
    const app = await openAttachments(made, editor);
    await expectShut(WRONG_ACCOUNT);

    app.goOffline();

    await expectShut(OFFLINE);
    expect(noticeKinds(made.device)).toContain('wrong-account');
  });

  it('is shut without a text while the session is still read', async () => {
    const made = await attachmentDevice(world, editor, { stored: STORED });

    const opened = await openWhileSessionIsRead(made, PATHS[editor]);

    try {
      await waitFor(() => {
        expect(made.device.status().ready).toBe(true);
      });
      expect(made.device.database.session.getState().kind).toBe('checking');
      expect(made.device.status().tie).not.toBeNull();
      await expectShut(null);
    } finally {
      await opened.finish();
    }
  });

  it('asks a local-only Device to sign in', async () => {
    const made = await attachmentDevice(world, editor, { stored: STORED });
    await made.device.database.session.signOut();
    await made.device.quiet();

    await openAttachments(made, editor);

    await expectShut(SIGN_IN);
  });

  it('asks to sign in again when the sign-in has expired', async () => {
    const made = await attachmentDevice(world, editor, { stored: STORED });
    made.device.login.answerRefresh({ status: 401 });

    await openAttachments(made, editor);

    expect(made.device.database.session.getState().kind).toBe('expired');
    await expectShut(SIGN_IN);
  });

  it('is shut without a text when signed in and not tied yet', async () => {
    const made = await attachmentDevice(world, editor, { stored: STORED, connect: false });
    made.device.net.setOffline(true);

    await openAttachments(made, editor);

    await waitFor(() => {
      expect(made.device.status()).toMatchObject({ ready: true, tie: null, notices: [] });
    });
    expect(made.device.database.session.getState().kind).toBe('signed-in');
    await expectShut(null);
  });
});
