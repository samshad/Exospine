import {
  type BudgetId,
  buildDeleteBundle,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type EntryId,
  type GoalId,
  type LoanId,
  type MinorUnits,
  type SavedReportId,
  type SavedTitleId,
  type TaxRate,
  type TaxRateId,
  utcMillis,
} from '@/domain';

import { demoSeedStatements } from '../dev/demo-seed';
import { ACC } from '../dev/demo-data';
import { BUDGET_LIMIT_INSERT_SELECT, limitInsertParams } from '../repositories/budget-row';
import { linkAttachmentStatement } from '../repositories/attachments-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { createSavedReportStatements } from '../repositories/saved-reports-repository';
import { createSavedTitleStatement } from '../repositories/saved-titles-repository';
import { createTaxRateStatements } from '../repositories/tax-rates-repository';
import { upsertCustomCurrencyStatement } from '../repositories/custom-currency-repository';
import { migrate } from '../schema/migrate';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { budgetStatement, testBudget } from './budget-fixture';
import { testEntry } from './entry-fixture';
import { goalStatement, testGoal } from './goal-fixture';
import { loanStatement, testLoan } from './loan-fixture';
import { createMemoryClient } from './memory-client';
import { taxFilingStatement, testTaxFiling } from './tax-filing-fixture';

/** The fixed clock of the sample, so building it twice gives the same bytes. */
const SAMPLE_AT = utcMillis(1_765_100_000_000);

/**
 * Made-up data in every table a Backup holds, plus `device_preferences`: the demo Ledger, a
 * binned Entry and its marker, a Saved Title, a Custom Currency, a Budget and one Category Limit, a Goal, a Loan, a Tax Rate, a Saved Report, a Tax Filing and an Attachment. Used to freeze one release's
 * stored format as a fixture (SRS 02 §5.7).
 */
export async function buildFormatSample(): Promise<{ database: Uint8Array; backup: string }> {
  const client = await createMemoryClient();
  try {
    await migrate(client);
    const binned = testEntry({
      id: 'sample-binned-entry' as EntryId,
      accountId: ACC.chequing,
      categoryId: 'demo-cat-pets' as CategoryId,
      title: 'Vet visit',
      updatedAt: SAMPLE_AT,
    });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: binned, categoryName: 'Pets' }],
      SAMPLE_AT,
      'sample-group',
    );
    await client.transaction([
      ...demoSeedStatements(),
      createEntryStatement(binned),
      ...deleteBundleStatements(bundle),
      createSavedTitleStatement(
        {
          id: 'sample-saved-title' as SavedTitleId,
          pattern: 'Corner Store',
          matchMode: 'contains',
          categoryId: 'cat-groceries' as CategoryId,
          subcategoryId: null,
          sortOrder: 0,
          createdAt: SAMPLE_AT,
        },
        SAMPLE_AT,
      ),
      upsertCustomCurrencyStatement(
        {
          id: 'sample-currency',
          code: 'XAU' as CurrencyCode,
          name: 'Gold',
          symbol: 'Au',
          exponent: 2,
        },
        SAMPLE_AT,
      ),
      budgetStatement(testBudget({ id: 'sample-budget' as BudgetId, name: 'Groceries' })),
      {
        sql: BUDGET_LIMIT_INSERT_SELECT,
        params: limitInsertParams(
          {
            budgetId: 'sample-budget' as BudgetId,
            categoryId: 'cat-groceries' as CategoryId,
            limitAmount: 30_000 as MinorUnits,
            limitShare: null,
          },
          SAMPLE_AT,
        ),
      },
      goalStatement(testGoal({ id: 'sample-goal' as GoalId, name: 'Holiday' })),
      loanStatement(testLoan({ id: 'sample-loan' as LoanId, name: 'Loan to Sam' })),
      ...createTaxRateStatements(
        {
          id: 'sample-tax-rate' as TaxRateId,
          name: 'Nova Scotia HST',
          label: 'HST',
          rate: 14_000 as TaxRate,
          isDefault: true,
          isArchived: false,
          sortOrder: 0,
          createdAt: SAMPLE_AT,
          updatedAt: SAMPLE_AT,
        },
        SAMPLE_AT,
      ),
      ...createSavedReportStatements(
        {
          id: 'sample-saved-report' as SavedReportId,
          name: 'Q4 Clinic Expenses',
          state: {
            version: CUSTOM_REPORT_STATE_VERSION,
            filter: EMPTY_REPORT_FILTER,
            view: DEFAULT_VIEW_SETTINGS,
          },
          sortOrder: 0,
          createdAt: SAMPLE_AT,
          updatedAt: SAMPLE_AT,
        },
        SAMPLE_AT,
      ),
      taxFilingStatement(
        testTaxFiling('sample-tax-filing', {
          periodStart: '2025-07-01' as CivilDate,
          periodEnd: '2025-09-30' as CivilDate,
          filedOn: '2025-10-15' as CivilDate,
          createdAt: SAMPLE_AT,
          updatedAt: SAMPLE_AT,
        }),
      ),
      linkAttachmentStatement({
        id: 'sample-attachment',
        entryId: 'demo-e04' as EntryId,
        driveFileId: 'sample-drive-file-0001',
        fileName: 'Weekly shop receipt.jpg',
        mediaType: 'image/jpeg',
        size: 184_320,
        createdAt: SAMPLE_AT,
        updatedAt: SAMPLE_AT,
      }),
      { sql: "INSERT INTO device_preferences (key, value) VALUES ('onboardingDone', 'true')" },
    ]);
    const envelope = await buildBackupSnapshot(client, { exportedAt: SAMPLE_AT });
    return { database: client.exportImage(), backup: JSON.stringify(envelope, null, 2) };
  } finally {
    await client.close();
  }
}
