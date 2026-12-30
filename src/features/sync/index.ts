/**
 * Public API of the `sync` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import { lazyNamed } from '@/shared/lib/lazy-page';

export const EraseAllSlot = lazyNamed(() => import('./EraseAllSlot'), 'EraseAllSlot');

export const SignInHubSlot = lazyNamed(() => import('./SignInHubSlot'), 'SignInHubSlot');

export const SyncNoticeSlot = lazyNamed(() => import('./SyncNoticeSlot'), 'SyncNoticeSlot');

export const SyncQuestionSlot = lazyNamed(() => import('./SyncQuestionSlot'), 'SyncQuestionSlot');

export { isQuestion, type SyncQuestion } from './model/question-view';

export const SignInPageSlot = lazyNamed(() => import('./SignInPageSlot'), 'SignInPageSlot');
