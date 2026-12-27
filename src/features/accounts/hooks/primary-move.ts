import { onBackupRestored } from '@/db';

/** Owner: the Accounts feature (close with Undo). Lifetime: the Undo window of one close, in memory only; any Primary change or a Restore clears it. */
let standing: symbol | null = null;

/** The Primary move of the last close, kept in memory for its Undo window (story 55); any Primary change or a Restore clears it. */
export function rememberPrimaryMove(): symbol {
  standing = Symbol('primary-move');
  return standing;
}

export function forgetPrimaryMove(): void {
  standing = null;
}

onBackupRestored(forgetPrimaryMove);

export function primaryMoveStands(token: symbol): boolean {
  return standing === token;
}
