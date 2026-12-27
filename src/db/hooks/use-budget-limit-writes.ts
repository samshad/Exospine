import {
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  convertLimits,
  type LimitMode,
  utcMillis,
  type UtcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import {
  type LimitBasis,
  limitHeldBack,
  limitsUnchangedSinceNow,
} from '../repositories/budget-limit-writes';
import {
  convertAllLimits,
  getBudget,
  removeLimit,
  upsertLimit,
} from '../repositories/budgets-repository';
import { listCategories } from '../repositories/categories-repository';
import { unchangedSinceNow } from '../repositories/guarded-delete-statements';
import { wherePart } from '../repositories/sql-fragment';
import { NOT_SAVED_TEXT, saveKeys } from '../save/save-keys';
import { planAgain } from './plan-again';
import { type PlannedWrite, usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

/** Each limit action has its own key, so saves, removals and conversions run in the order made. */
const refreshed = [queryKeys.budgets];

export interface RemoveLimitInput {
  budgetId: BudgetId;
  categoryId: CategoryId;
}

export interface ConvertAllLimitsInput {
  budgetId: BudgetId;
  toMode: LimitMode;
}

export type LateSwitch = 'not-saved' | 'unchecked';

interface Switched {
  readonly held?: true;
}

/** What a kept limit has to tell: it was not saved, or that could not be checked. */
export type LateLimit<Limit extends BudgetLimit = BudgetLimit> =
  { readonly kind: 'not-saved'; readonly limit: Limit } | { readonly kind: 'unchecked' };

interface SavedLimit {
  readonly pressedAt: UtcMillis;
  readonly held?: true;
}

/** A limit as pressed; `under` is the mode and currency of the Budget it was typed under. */
type PressedLimit = BudgetLimit & { readonly under?: LimitBasis };

/**
 * True when the stored Budget has another mode or currency than the limit was typed under. Then it
 * can never be stored: a switch back goes after it (`turns.ts`), and the check after the write
 * could not tell a limit that switch converted. A Budget that is gone or cannot be read says no.
 */
async function typedUnderAnother(client: ReadClient, { budgetId, under }: PressedLimit) {
  if (under === undefined) return false;
  const stored = await getBudget(client, budgetId).catch(() => null);
  if (stored === null) return false;
  const { limitMode, currency } = stored.budget;
  return limitMode !== under.limitMode || currency !== under.currency;
}

/**
 * Sets or changes one Category Limit. Its Budget or Category may be gone by the time it is written
 * (a merge or delete that waited): then it is not saved, which a press that waits is told by an
 * error, and `onLate` hears for a change the Save Tracker kept. It hears the limit as it was
 * pressed, with what the caller added to it. Nor is it saved, or sent, when the stored Budget
 * already has another mode or currency than it was typed under.
 */
export function useUpsertLimit<Limit extends PressedLimit = BudgetLimit>(
  onLate?: (late: LateLimit<Limit>) => void,
): UseMutationResult<SavedLimit, DbError, Limit> {
  return useReadThenWrite(
    async (client, limit: Limit, now) => {
      if (await typedUnderAnother(client, limit)) throw new StorageError(new Error(NOT_SAVED_TEXT));
      const result: SavedLimit = { pressedAt: now };
      return {
        key: saveKeys.budgetAction(newId()),
        statements: [upsertLimit(limit, now, limit.under)],
        result,
      };
    },
    refreshed,
    async (client, limit, result, { again, late, notWritten }) => {
      if (!(await again(() => limitHeldBack(client, limit, result.pressedAt)))) return result;
      notWritten();
      if (late) return { ...result, held: true as const };
      throw new StorageError(new Error(NOT_SAVED_TEXT));
    },
    // Always given: without it a kept change is never checked.
    (result, _saidUnchecked, limit) => {
      if (result.held) onLate?.({ kind: 'not-saved', limit });
    },
    () => onLate?.({ kind: 'unchecked' }),
  );
}

/** Removes one Category Limit and leaves its Delete Marker. */
export function useRemoveLimit(): UseMutationResult<void, DbError, RemoveLimitInput> {
  return usePlannedWrite(
    ({ budgetId, categoryId }: RemoveLimitInput, now) =>
      voidWrite(saveKeys.budgetAction(newId()), removeLimit(budgetId, categoryId, now, newId())),
    refreshed,
  );
}

/** Per open database and Budget: the switch pressed last. */
const latestSwitch = new WeakMap<ReadClient, Map<BudgetId, ConvertAllLimitsInput>>();

function notePress(client: ReadClient, input: ConvertAllLimitsInput): void {
  const budgets = latestSwitch.get(client) ?? new Map<BudgetId, ConvertAllLimitsInput>();
  latestSwitch.set(client, budgets.set(input.budgetId, input));
}

/**
 * The switch still has to be written: the Budget stands in the other mode, and no switch of it was
 * pressed since. A later one may have switched it back after this one landed.
 */
async function stillToSwitch(client: ReadClient, input: ConvertAllLimitsInput) {
  const stored = await getBudget(client, input.budgetId);
  if (stored === null || stored.budget.limitMode === input.toMode) return false;
  return latestSwitch.get(client)?.get(input.budgetId) === input;
}

/** From the stored rows, never the page. Nothing to write once the Budget is gone or switched. */
async function planSwitch(
  client: ReadClient,
  { budgetId, toMode }: ConvertAllLimitsInput,
  now: UtcMillis,
): Promise<PlannedWrite<Switched>> {
  // Both before the rows are read: what is saved after them holds the switch back.
  const row = await unchangedSinceNow(client, 'budgets', budgetId);
  const limits = await limitsUnchangedSinceNow(client, budgetId);
  const [stored, categories] = await Promise.all([
    getBudget(client, budgetId),
    listCategories(client),
  ]);
  const statements =
    stored === null || stored.budget.limitMode === toMode
      ? []
      : convertAllLimits(
          stored.budget,
          convertLimits(stored.budget, stored.limits, categories, toMode),
          toMode,
          now,
          wherePart(row, limits),
        );
  return { key: saveKeys.budgetLimitMode(budgetId), statements, result: {} };
}

/**
 * Switches every limit and the Budget's limit mode in one write (all or nothing). It is planned
 * from the stored rows, and planned again when they changed before it landed, `MAX_PLANS` times
 * at most; then it is not saved. `onLate` hears that of a change the Save Tracker kept.
 */
export function useConvertAllLimits(
  onLate?: (late: LateSwitch) => void,
): UseMutationResult<Switched, DbError, ConvertAllLimitsInput> {
  return useReadThenWrite(
    (client, input: ConvertAllLimitsInput, now) => {
      notePress(client, input);
      return planSwitch(client, input, now);
    },
    refreshed,
    async (client, input, result, tools) => {
      if (!(await tools.again(() => stillToSwitch(client, input)))) return result;
      const next = await planAgain(tools, () => planSwitch(client, input, utcMillis(deviceNow())));
      if (next !== null) return tools.write(next);
      if (tools.late) return { held: true as const };
      throw new StorageError(new Error(NOT_SAVED_TEXT));
    },
    // Always given: without it a kept switch is never checked.
    (result) => {
      if (result.held) onLate?.('not-saved');
    },
    () => onLate?.('unchecked'),
  );
}
