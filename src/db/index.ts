/**
 * Public API of the local database layer: the SQLite WASM Web Worker client,
 * repositories, Save Tracker, single-tab lock and TanStack Query hooks. This is
 * the app's "server state" equivalent; see docs/ARCHITECTURE.md.
 */
export type { DbError, SqlValue, Statement } from './client/db-client';
export * from './attachments';
export * from './budgets';
export * from './goals';
export * from './loans';
export * from './reports';
export * from './sync-device';
export * from './tax';
export { useDatabase } from './hooks/database-context';
export { type FiledQuestionPort, FiledQuestionProvider } from './hooks/filed-question-port';
export { DatabaseProvider } from './hooks/DatabaseProvider';
export { newQueryClient } from './hooks/query-client';
export { queryKeys } from './hooks/query-keys';
export {
  useAccountBalanceOn,
  useAccountPeriodEntries,
  useAccountSummaries,
  useAccountTransferPartnerIds,
  useAccountUsage,
  useTransfersBetweenAccountsCount,
} from './hooks/use-account-stats';
export {
  type CloseAccountInput,
  type CloseAccountResult,
  type CreateAccountInput,
  type DeleteAccountInput,
  type DeleteAccountResult,
  type ReorderAccountsInput,
  type UndoCloseInput,
  type UndoDeleteAccountInput,
  type UpdateAccountResult,
  useCloseAccount,
  useCreateAccount,
  useDeleteAccount,
  usePurgeAccountDeletedEntries,
  useReorderAccounts,
  useUndoCloseAccount,
  useUndoDeleteAccount,
  useUpdateAccount,
} from './hooks/use-account-writes';
export * from './counted';
export { newEntryId } from './hooks/new-entry-id';
export { useAccounts } from './hooks/use-accounts';
export { useAutoAddTitles, useSetAutoAddTitles } from './hooks/use-auto-add-titles';
export {
  type AutoPaySettingInput,
  useAutoPaySettings,
  useSetAutoPaySetting,
} from './hooks/use-auto-pay-settings';
export { useBackupReminderFacts } from './hooks/use-backup-reminder';
export * from './hooks/use-backup-restore';
export { onBackupRestored } from './hooks/backup-restored';
export {
  type ArchiveBookInput,
  type ArchiveBookResult,
  type DeleteBookInput,
  type DeleteBookResult,
  type UndoDeleteBookInput,
  type UndoArchiveBookInput,
  useArchiveBook,
  useCreateBook,
  useDeleteBook,
  useUnarchiveBook,
  useUndoArchiveBook,
  useUndoDeleteBook,
  useUpdateBook,
} from './hooks/use-book-writes';
export { useBooks } from './hooks/use-books';
export * from './hooks/use-add-suggested-categories';
export {
  type ArchiveCategoryInput,
  type DeleteCategoryInput,
  type DeleteCategoryResult,
  type ReorderCategoriesInput,
  type UnarchiveCategoryInput,
  useArchiveCategory,
  useCreateCategory,
  useDeleteCategory,
  useReorderCategories,
  useUndoArchiveCategory,
  useUnarchiveCategory,
} from './hooks/use-category-writes';
export * from './hooks/use-save-category';
export { useCategories } from './hooks/use-categories';
export { useCategoryEntryFacts } from './hooks/use-category-entry-facts';
export { useCategoryHelp } from './hooks/use-category-help';
export {
  type MergeCategoryInput,
  type MergeCategoryResult,
  useMergeCategory,
} from './hooks/use-category-merge';
export { type MergeAccountsInput, useMergeAccounts } from './hooks/use-account-merge';
export * from './hooks/use-clear-device';
export { useEraseAllData } from './hooks/use-erase-all-data';
export { AnswerLostError } from './client/storage-error';
export { errorMessage } from './client/error-message';
export {
  type BulkDeleteInput,
  type BulkDeleteResult,
  useBulkDelete,
} from './hooks/use-bulk-writes';
export { type BulkWriteSkip, type BulkWriteSkipReason } from './hooks/bulk-support';
export {
  type BulkEditInput,
  type BulkEditPick,
  type BulkEditResult,
  type UndoBulkEditResult,
  useBulkEdit,
  useUndoBulkEdit,
} from './hooks/use-bulk-edit-writes';
export {
  type BulkCopyInput,
  type BulkCopyResult,
  type UndoBulkCopyResult,
  useBulkCopy,
  useUndoBulkCopy,
} from './hooks/use-bulk-copy-writes';
export type { BulkCopyToken, BulkEditToken } from './repositories/bulk-statements';
export {
  type BulkRemoveBudgetInput,
  type BulkRemoveBudgetResult,
  useBulkRemoveBudget,
} from './hooks/use-bulk-remove-budget';
export { useCopyEntry } from './hooks/use-copy-writes';
export {
  type SaveCustomCurrencyInput,
  useCustomCurrencies,
  useCustomCurrencyUsage,
  useSaveCustomCurrency,
} from './hooks/use-custom-currencies';
export { useDeleteCustomCurrency } from './hooks/use-custom-currency-delete';
export { type CsvExportHandle, type CsvExportResult, useCsvExport } from './hooks/use-csv-export';
export {
  type CsvImportContext,
  type CsvImportContextResult,
  useCsvImport,
  useImportContext,
} from './hooks/use-csv-import';
export { useCycleStartDay, useSetCycleStartDay } from './hooks/use-cycle-start-day';
export {
  type DeleteEntryInput,
  type DeleteTransferInput,
  type LateUndoGroup,
  useDeleteEntry,
  useDeleteTransfer,
  useUndoGroup,
} from './hooks/use-delete-writes';
export { useDevicePreference, useSetDevicePreference } from './hooks/use-device-preference';
export {
  type SaveEntryInput,
  useEntry,
  useSaveEntry,
  useTransferHalves,
} from './hooks/use-entries';
export { LEDGER_NARROWING } from './hooks/ledger-narrowing';
export {
  useFilteredEntries,
  useFilteredTotals,
  useSelectAllKeys,
} from './hooks/use-filtered-entries';
export {
  useFormattingSettings,
  useUpdateFormattingSettings,
} from './hooks/use-formatting-settings';
export { useHasAnyEntries } from './hooks/use-any-entries';
export { useDayTotals } from './hooks/use-day-totals';
export { useMonthTotals } from './hooks/use-month-totals';
export { useRecentEntries } from './hooks/use-recent-entries';
export { useMonthRows, useWaitingEntries } from './hooks/use-schedule-reads';
export { useAutoPayRun } from './hooks/use-auto-pay-run';
export {
  type ResolveInput,
  type ResolveResult,
  useResolve,
  useUndoResolution,
} from './hooks/use-resolution-writes';
export { useBulkRemoveReads, useSelectionRows } from './hooks/use-selection-rows';
export { useReadSelectionRows } from './hooks/use-selection-rows';
export { isSwitchNotMade, type TransferWrite, useSaveTransfer } from './hooks/use-transfer-writes';
export { useConfirmMainCurrency, useMainCurrency } from './hooks/use-main-currency';
export { useSetMainCurrency } from './hooks/use-set-main-currency';
export {
  type StoragePersistenceState,
  useStoragePersistence,
} from './hooks/use-storage-persistence';
export {
  usePreselectedAccountId,
  usePrimaryAccountId,
  useSetPrimaryAccount,
} from './hooks/use-primary-account';
export { useRecentlyDeleted } from './hooks/use-recently-deleted';
export { type SessionActions, useSession, useSessionActions } from './hooks/use-session';
export {
  type LateRestore,
  type RestoreGroupResult,
  type RestoreItemInput,
  useDeleteForever,
  useEmptyRecentlyDeleted,
  useRestoreGroup,
  useRestoreItem,
  useRestoreLinkChoice,
} from './hooks/use-restore-writes';
export { useApplyRetention, usePurgeExpired, useRetention } from './hooks/use-retention';
export type { RestoreOutcome } from './repositories/recently-deleted-restore';
export { type RefusedSaves, useRefusedSaves, useSaveState } from './hooks/use-save-state';
export { RefusedWriteError } from './client/refused-write-error';
export {
  useCreateSavedTitle,
  useDeleteSavedTitle,
  useSavedTitles,
  useUpdateSavedTitle,
} from './hooks/use-saved-titles';
export type { AccountSummary } from './repositories/account-stats-repository';
export type { StoredCustomCurrency } from './repositories/custom-currency-repository';
export type { DevicePreferenceKey } from './repositories/device-preferences-repository';
export type { EntryEditField, EntryEditFields } from './repositories/entry-columns';
export type { FilteredPage } from './repositories/filtered-entries';
export { LoanRowUndoError } from './repositories/recently-deleted-undo-loans';
export type { WaitingQuery } from './repositories/schedule-queries';
export type { SelectionRow } from './repositories/selection-rows';
export { type SyncActions, useSyncActions, useSyncStatus } from './hooks/use-sync';
export type { DrivePort, DriveToken } from './sync/drive-port';
export type { SyncService } from './sync/sync-service';
export { browserKeyValueStore, type KeyValueStore } from './save/ports';
export { type SaveKey, saveKeys } from './save/save-keys';
export type { SaveState } from './save/save-state';
export type { LoginPort } from './session/login-port';
export type { ReturnResult, SessionService, SessionState } from './session/session-service';
export { clearDeviceStatements } from './snapshot/clear-device';
export { watchDeviceCleared } from './snapshot/device-cleared';
export {
  buildBackupSnapshot,
  type BuildBackupSnapshotOptions,
  computeBackupChecksum,
} from './snapshot/export-snapshot';
export {
  parseAndVerifyBackup,
  type RestoreBackupError,
  type RestoreBackupErrorCode,
  type RestoreBackupInput,
  type RestoreBackupResult,
  restoreBackupSnapshot,
} from './snapshot/restore-snapshot';
export {
  browserStartupDeps,
  type Database,
  startDatabase,
  type StartupDeps,
  type StartupResult,
} from './startup/start-database';
export { createTabOwnership, type OwnershipState, type TabOwnership } from './tabs/tab-ownership';
