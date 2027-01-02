// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { attachmentAccess, showsAttachments, type Access, type AttachmentSession } from '@/domain';

import type { SyncNotice } from '../../sync/status';

interface State {
  offered: boolean;
  session: AttachmentSession;
  tied: boolean;
  online: boolean;
  notices: SyncNotice[];
  locked: boolean;
}

/** Signed in, tied, online, nothing in the way. */
const ready: State = {
  offered: true,
  session: 'signed-in',
  tied: true,
  online: true,
  notices: [],
  locked: false,
};

const yes: Access = { kind: 'yes' };
const hidden: Access = { kind: 'hidden' };
type Reason = Extract<Access, { kind: 'shut' }>['reason'];
const shut = (reason: Reason): Access => ({ kind: 'shut', reason });

const wrongAccount: SyncNotice = { kind: 'wrong-account', tiedEmail: 'a@example.com' };
const erased: SyncNotice = { kind: 'erased' };
const removed: SyncNotice = { kind: 'removed' };
const joinChoice: SyncNotice = { kind: 'join-choice' };

type Line = [string, Partial<State>, Access, Access, Access];

const table: Line[] = [
  ['locked and ready', { locked: true }, hidden, yes, hidden],
  ['locked and offline', { locked: true, online: false }, hidden, shut('offline'), hidden],
  [
    'locked and local only',
    { locked: true, session: 'local-only' },
    hidden,
    shut('sign-in'),
    hidden,
  ],
  ['offline', { online: false }, shut('offline'), shut('offline'), yes],
  ['with an offline session', { session: 'offline' }, shut('offline'), shut('offline'), yes],
  ['reading the session', { session: 'checking' }, shut(null), shut(null), yes],
  ['local only', { session: 'local-only' }, shut('sign-in'), shut('sign-in'), yes],
  ['sign-in expired', { session: 'expired' }, shut('sign-in'), shut('sign-in'), yes],
  [
    'local only where sign-in is not offered',
    { offered: false, session: 'local-only' },
    hidden,
    shut('sign-in'),
    yes,
  ],
  [
    'expired where sign-in is not offered',
    { offered: false, session: 'expired' },
    hidden,
    shut('sign-in'),
    yes,
  ],
  [
    'offline and local only where sign-in is not offered',
    { offered: false, session: 'local-only', online: false },
    shut('offline'),
    shut('offline'),
    yes,
  ],
  ['ready where sign-in is not offered', { offered: false }, yes, yes, yes],
  [
    'on the wrong account',
    { notices: [wrongAccount] },
    shut('wrong-account'),
    shut('wrong-account'),
    yes,
  ],
  ['after an erase', { notices: [erased] }, shut('erased'), shut('erased'), yes],
  [
    'removed from Sync',
    { notices: [removed] },
    { kind: 'shut', reason: 'removed' },
    { kind: 'shut', reason: 'removed' },
    yes,
  ],
  [
    'with the first-join question open',
    { notices: [joinChoice] },
    { kind: 'shut', reason: 'join-choice' },
    { kind: 'shut', reason: 'join-choice' },
    yes,
  ],
  ['signed in but not tied', { tied: false }, shut(null), shut(null), yes],
  ['signed in and tied', {}, yes, yes, yes],

  // A state that fits two neighbouring lines takes the upper one.
  [
    'offline while the session is read',
    { online: false, session: 'checking' },
    shut('offline'),
    shut('offline'),
    yes,
  ],
  [
    'reading the session with a blocking notice',
    { session: 'checking', notices: [erased] },
    shut(null),
    shut(null),
    yes,
  ],
  [
    'local only with a blocking notice',
    { session: 'local-only', notices: [erased] },
    shut('sign-in'),
    shut('sign-in'),
    yes,
  ],
  [
    'local only and not tied',
    { session: 'local-only', tied: false },
    shut('sign-in'),
    shut('sign-in'),
    yes,
  ],
  [
    'not tied with a blocking notice',
    { tied: false, notices: [erased] },
    shut('erased'),
    shut('erased'),
    yes,
  ],
];

describe('what a person may do with the Attachments of an Entry', () => {
  it.each(table)('when %s', (_label, over, add, read, remove) => {
    expect(attachmentAccess({ ...ready, ...over })).toEqual({ add, read, remove });
  });

  const lockedRead: [string, Partial<State>, Reason][] = [
    ['reading the session', { session: 'checking' }, null],
    ['sign-in expired', { session: 'expired' }, 'sign-in'],
    ['on the wrong account', { notices: [wrongAccount] }, 'wrong-account'],
    ['after an erase', { notices: [erased] }, 'erased'],
    ['removed from Sync', { notices: [removed] }, 'removed'],
    ['with the first-join question open', { notices: [joinChoice] }, 'join-choice'],
    ['signed in but not tied', { tied: false }, null],
  ];

  it.each(lockedRead)('when locked and %s, may only not read', (_label, over, reason) => {
    expect(attachmentAccess({ ...ready, ...over, locked: true })).toEqual({
      add: hidden,
      read: shut(reason),
      remove: hidden,
    });
  });

  const harmless: SyncNotice[] = [
    { kind: 'newer-version', found: 2, supported: 1, device: 'Phone' },
    { kind: 'currency-clash', code: 'USD', devices: ['Phone', 'Laptop'] },
    { kind: 'brake', count: 30, device: 'Phone' },
    { kind: 'sign-in-expired' },
    { kind: 'restored', safetyId: null },
    { kind: 'safety-saved', safetyId: 's1' },
  ];

  it.each(harmless)('is not stopped by the notice $kind', (notice) => {
    expect(attachmentAccess({ ...ready, notices: [notice] })).toEqual({
      add: yes,
      read: yes,
      remove: yes,
    });
  });

  it('finds a blocking notice behind a harmless one', () => {
    const notices: SyncNotice[] = [{ kind: 'restored', safetyId: null }, erased];
    expect(attachmentAccess({ ...ready, notices })).toEqual({
      add: shut('erased'),
      read: shut('erased'),
      remove: yes,
    });
  });
});

describe('whether the Attachments section is shown', () => {
  it.each([
    [false, false, 0, false],
    [false, false, 2, true],
    [false, true, 0, true],
    [false, true, 2, true],
    [true, false, 0, true],
    [true, false, 2, true],
    [true, true, 0, true],
    [true, true, 2, true],
  ])('offered %s, tied %s, %i stored', (offered, tied, stored, expected) => {
    expect(showsAttachments({ offered, tied, stored })).toBe(expected);
  });
});
