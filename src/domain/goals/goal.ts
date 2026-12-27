import type { CivilDate } from '../dates/civil-date';
import { hasIdShape } from '../id-shape';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';

export type GoalId = string & { readonly __brand: 'GoalId' };

/** Letters, digits, `-` and `_`, 1 to 64 characters; the only way to make a GoalId from text. */
export function parseGoalId(text: string): Result<GoalId, 'invalid-id'> {
  return hasIdShape(text) ? ok(text as GoalId) : err('invalid-id');
}

/** Every field of 02 §2.8. A Goal has no Book. Emoji is stored empty in M3.3a (no editor field). */
export interface Goal {
  readonly id: GoalId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly targetAmount: MinorUnits;
  readonly targetDate: CivilDate | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly emoji: string | null;
  readonly isPinned: boolean;
  readonly isArchived: boolean;
  readonly sortOrder: number;
}

/** What a Goal total shows: what is saved, or what is left to save (the per-device preference). */
export type GoalTotalDisplay = 'saved' | 'remaining';
