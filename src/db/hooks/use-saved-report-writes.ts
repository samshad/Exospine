import {
  type CustomReportState,
  type SavedReport,
  type SavedReportId,
  savedReportNameProblem,
  savedReportsFull,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import { rowExists } from '../repositories/guarded-delete-statements';
import {
  createSavedReportStatements,
  listSavedReports,
  renameSavedReportStatement,
  reorderSavedReportsStatements,
  updateSavedReportStateStatement,
} from '../repositories/saved-reports-repository';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { type PlannedWrite, usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

const INVALIDATE = [queryKeys.savedReports];

/** A create or Rename reads the list for its name check and saves on the key of its action. */
async function readForAction(client: ReadClient, actionId: string) {
  return { key: saveKeys.savedReportAction(actionId), reports: await listSavedReports(client) };
}

/** A refusal before any write. */
const noWrite = <Result>(key: SaveKey, result: Result): PlannedWrite<Result> => ({
  key,
  statements: [],
  result,
});

export interface CreateSavedReportInput {
  /** One id per Save Report dialog: a second press saves the same report. */
  id: SavedReportId;
  name: string;
  state: CustomReportState;
}

/** The report made, a refusal before any write, or a create the SQL guard held back (`full`). */
export type CreateSavedReportResult =
  { kind: 'created'; id: SavedReportId } | { kind: 'name-taken' } | { kind: 'full' };

/**
 * Save and Save as new…: refuses a taken name or a full list before writing. A second press with the
 * same id replaces a first one still waiting; one already stored takes the new name and state.
 */
export const useCreateSavedReport = (): UseMutationResult<
  CreateSavedReportResult,
  DbError,
  CreateSavedReportInput
> =>
  useReadThenWrite<CreateSavedReportInput, CreateSavedReportResult>(
    async (client, { id, name, state }, now) => {
      const { key, reports } = await readForAction(client, id);
      if (savedReportNameProblem(name, reports, id) === 'name-taken') {
        return noWrite(key, { kind: 'name-taken' });
      }
      const stored = reports.some((report) => report.id === id);
      if (!stored && savedReportsFull(reports.length)) return noWrite(key, { kind: 'full' });
      const report: SavedReport = {
        id,
        name: name.trim(),
        state,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      };
      return {
        key,
        statements: [
          ...createSavedReportStatements(report, now),
          // A first try may land after the read above: the create then writes nothing, these do.
          renameSavedReportStatement(id, report.name, now),
          updateSavedReportStateStatement(id, state, now),
        ],
        result: { kind: 'created', id },
      };
    },
    INVALIDATE,
    // The guard writes nothing when another tab filled the list after the read above.
    async (client, _input, result) =>
      result.kind === 'created' && !(await rowExists(client, 'saved_reports', result.id))
        ? { kind: 'full' }
        : result,
  );

export interface UpdateSavedReportInput {
  id: SavedReportId;
  state: CustomReportState;
}

/** Save Changes: the state replaces the stored one; the name and place stay. */
export const useUpdateSavedReport = () =>
  usePlannedWrite(
    ({ id, state }: UpdateSavedReportInput, now) =>
      voidWrite(saveKeys.savedReport(id), [updateSavedReportStateStatement(id, state, now)]),
    INVALIDATE,
  );

export interface RenameSavedReportInput {
  id: SavedReportId;
  name: string;
}

export type RenameSavedReportResult = { kind: 'renamed' } | { kind: 'name-taken' };

/** Rename: refuses a name another report already has (its own name is fine). */
export const useRenameSavedReport = (): UseMutationResult<
  RenameSavedReportResult,
  DbError,
  RenameSavedReportInput
> =>
  useReadThenWrite<RenameSavedReportInput, RenameSavedReportResult>(
    async (client, { id, name }, now) => {
      // Its own key: a Rename writes only the name, so it must never replace a waiting Save Changes.
      const { key, reports } = await readForAction(client, newId());
      if (savedReportNameProblem(name, reports, id) === 'name-taken') {
        return noWrite(key, { kind: 'name-taken' });
      }
      return {
        key,
        statements: [renameSavedReportStatement(id, name.trim(), now)],
        result: { kind: 'renamed' },
      };
    },
    INVALIDATE,
  );

export interface ReorderSavedReportsInput {
  current: readonly SavedReport[];
  orderedIds: readonly SavedReportId[];
}

/** A drag to a new order: places 0 to n-1. */
export const useReorderSavedReports = () =>
  usePlannedWrite(
    ({ current, orderedIds }: ReorderSavedReportsInput, now) =>
      voidWrite(saveKeys.savedReportOrder, reorderSavedReportsStatements(current, orderedIds, now)),
    INVALIDATE,
  );
