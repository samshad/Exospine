/** Plan §5, the table of `attachmentAccess`, as `useAttachmentAccess` reads it on a real Device. */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Access, AttachmentAccess } from '@/domain';
import { useAttachmentAccess } from '@/db';
import { wrapperFor } from '@/db/testing';

import { FAKE_REFRESH_ANSWER } from '../testing/fake-login-port';
import { createWorld, type Device, OTHER_PERSON, tick } from './helpers/sync-devices';
import { removeDevice } from './helpers/sync-replace-rows';
import { joinChoice, noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
  vi.restoreAllMocks();
});

const yes: Access = { kind: 'yes' };
const hidden: Access = { kind: 'hidden' };
type Reason = Extract<Access, { kind: 'shut' }>['reason'];
const shut = (reason: Reason): Access => ({ kind: 'shut', reason });

const READY: AttachmentAccess = { add: yes, read: yes, remove: yes };
const READING: AttachmentAccess = { add: shut(null), read: shut(null), remove: yes };
const stopped = (reason: Reason): AttachmentAccess => ({
  add: shut(reason),
  read: shut(reason),
  remove: yes,
});
/** Sign-in is not offered in this build, so where the table says "Sign in", Add is not shown. */
const SIGN_IN: AttachmentAccess = { add: hidden, read: shut('sign-in'), remove: yes };

const open = (device: Device, locked = false) =>
  renderHook(() => useAttachmentAccess({ locked }), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });

const reads = (hook: ReturnType<typeof open>, wanted: AttachmentAccess) =>
  waitFor(() => {
    expect(hook.result.current).toEqual(wanted);
  });

/** What the browser does when the connection comes or goes. */
function browserSays(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

async function signedOut() {
  const device = await world.device();
  await device.database.session.signOut();
  await device.quiet();
  return device;
}

async function expired() {
  const device = await world.device();
  device.login.answerRefresh({ status: 401 });
  await device.restart();
  expect(device.database.session.getState().kind).toBe('expired');
  return device;
}

async function offlineSession() {
  const device = await world.device();
  device.login.goOffline();
  await device.restart();
  expect(device.database.session.getState().kind).toBe('offline');
  return device;
}

async function wrongAccount() {
  const device = await world.device();
  device.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON } });
  await device.restart();
  expect(noticeKinds(device)).toEqual(['wrong-account']);
  return device;
}

/** Drive cannot be reached at the first join: the status is read, and no Account Tie is made. */
async function notTied() {
  const device = await world.device({ connect: false });
  device.net.setOffline(true);
  await device.connect();
  expect(device.status()).toMatchObject({ ready: true, tie: null, notices: [] });
  return device;
}

describe('what the editor of an Entry may do with its files', () => {
  it.each([
    ['signed in and tied', () => world.device(), READY],
    ['local only', signedOut, SIGN_IN],
    ['with an expired sign-in', expired, SIGN_IN],
    ['with a session that is offline', offlineSession, stopped('offline')],
    ['signed in on the wrong account', wrongAccount, stopped('wrong-account')],
    ['signed in and not tied yet', notTied, READING],
    [
      'with the first-join question open',
      async () => (await joinChoice(world)).b,
      stopped('join-choice'),
    ],
  ] as const)('%s', async (_name, setUp, wanted) => {
    const hook = open(await setUp());

    await reads(hook, wanted);
  });

  it('stops when another Device erases all data', async () => {
    const a = await world.device();
    const b = await world.device();
    const hook = open(b);
    await reads(hook, READY);

    await a.database.sync.eraseAll();
    await a.quiet();
    await b.check();

    expect(noticeKinds(b)).toEqual(['erased']);
    await reads(hook, stopped('erased'));
  });

  it('stops when this Device is removed from Sync', async () => {
    const device = await world.device();
    const hook = open(device);
    await reads(hook, READY);

    await removeDevice(world, device);
    await device.check();

    expect(noticeKinds(device)).toEqual(['removed']);
    await reads(hook, stopped('removed'));
  });

  it('is shut without a text until the Sync status is known', async () => {
    const device = await world.device({ connect: false });
    expect(device.status().ready).toBe(false);
    const hook = open(device);
    // Long enough for the session and every read to answer: only the Sync status is missing.
    await tick(200);
    expect(hook.result.current).toEqual(READING);

    await device.connect();

    await reads(hook, READY);
  });

  it('is shut without a text while the session is read', async () => {
    const device = await world.device();
    const before = device.database;
    const answer = device.login.hold('refresh');
    const restarted = device.restart({ connect: false });
    await vi.waitFor(() => {
      expect(device.database).not.toBe(before);
    });
    device.database.sync.connect(device.queryClient);
    await tick(200);
    expect(device.database.session.getState().kind).toBe('checking');
    const hook = open(device);
    await tick(200);
    expect(hook.result.current).toEqual(READING);

    answer();
    await restarted;

    await reads(hook, READY);
  });

  it('follows the connection while it is open', async () => {
    const hook = open(await world.device());
    await reads(hook, READY);

    browserSays(false);
    await reads(hook, stopped('offline'));

    browserSays(true);
    await reads(hook, READY);
  });

  it.each([
    ['ready', () => world.device(), true, yes],
    ['offline', () => world.device(), false, shut('offline')],
    ['local only', signedOut, true, shut('sign-in')],
  ] as const)('of a locked Entry, %s, may at most open', async (_name, setUp, online, read) => {
    const device = await setUp();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);

    const hook = open(device, true);

    await reads(hook, { add: hidden, read, remove: hidden });
  });
});
