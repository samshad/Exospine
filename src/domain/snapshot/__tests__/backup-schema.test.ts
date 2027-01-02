import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT_VERSION,
  MAX_BACKUP_BYTES,
  SYNCED_BACKUP_TABLES,
  backupFilename,
  canonicalizeBackupData,
  resolveRestoredPrimaryAccountId,
  validateBackupEnvelope,
  validateRestoredReferences,
  type BackupData,
  type BackupEnvelope,
} from '../backup-schema';
import type { AccountId } from '../../accounts/account';
import {
  CUSTOM_REPORT_STATE_VERSION,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
} from '../../reports/report-state';
import { EMPTY_REPORT_FILTER } from '../../reports/report-filter';
import type { CivilDate } from '../../dates/civil-date';

function makeValidData(overrides: Partial<BackupData> = {}): BackupData {
  return {
    books: [
      {
        id: 'home',
        name: 'Home',
        kind: 'personal',
        colour: null,
        icon: null,
        sort_order: 0,
        is_default: 1,
        is_archived: 0,
        created_at: 0,
        updated_at: 0,
      },
    ],
    accounts: [
      {
        id: 'default',
        name: 'Cash',
        account_type: 'cash',
        last4: null,
        currency: 'CAD',
        default_book_id: 'home',
        colour: null,
        sort_order: 0,
        is_default: 1,
        is_closed: 0,
        created_at: 1000,
        updated_at: 1000,
      },
    ],
    synced_settings: [],
    categories: [],
    entries: [],
    saved_titles: [],
    recently_deleted: [],
    delete_markers: [],
    custom_currencies: [],
    budgets: [],
    budget_category_limits: [],
    goals: [],
    loans: [],
    tax_rates: [],
    saved_reports: [],
    tax_filings: [],
    entry_attachments: [],
    ...overrides,
  };
}

function makeValidEnvelope(overrides: Partial<BackupEnvelope> = {}): BackupEnvelope {
  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    migrations: ['0100-core', '0210-entries-categories'],
    exportedAt: 1_700_000_000_000,
    appVersion: '0.1.0',
    checksum: 'a'.repeat(64),
    data: makeValidData(),
    ...overrides,
  };
}

const stamps = { created_at: 1000, updated_at: 1000 };
const entry = {
  id: 'e1',
  kind: 'standard',
  direction: 'outflow',
  status: 'posted',
  amount: 500,
  currency: 'CAD',
  occurred_on: '2026-12-14',
  title: '',
  note: '',
  excluded_budget_ids: '[]',
  tax_is_manual: 0,
  next_occurrence_created: 0,
  ...stamps,
};

describe('backup-schema', () => {
  it('defines format version 1, 100 MB cap, and 17 synced tables excluding device_preferences', () => {
    expect(BACKUP_FORMAT_VERSION).toBe(1);
    expect(MAX_BACKUP_BYTES).toBe(100 * 1024 * 1024);
    expect(SYNCED_BACKUP_TABLES).toHaveLength(17);
    expect(SYNCED_BACKUP_TABLES).toContain('tax_rates');
    expect(SYNCED_BACKUP_TABLES).toContain('saved_reports');
    expect(SYNCED_BACKUP_TABLES).toContain('tax_filings');
    expect(SYNCED_BACKUP_TABLES.at(-1)).toBe('entry_attachments');
    expect(SYNCED_BACKUP_TABLES).not.toContain('device_preferences');
    expect(SYNCED_BACKUP_TABLES).toContain('custom_currencies');
    expect(SYNCED_BACKUP_TABLES).toContain('budgets');
    expect(SYNCED_BACKUP_TABLES).toContain('budget_category_limits');
    expect(SYNCED_BACKUP_TABLES).toContain('goals');
    expect(SYNCED_BACKUP_TABLES).toContain('loans');
  });

  it('validates Budget and Category Limit rows and rejects a malformed one', () => {
    const budget = {
      id: 'b1',
      name: 'Groceries',
      currency: 'CAD',
      book_id: 'home',
      kind: 'automatic',
      side: 'expense',
      amount: 60000,
      limit_mode: 'fixed',
      period_unit: 'monthly',
      period_length: 1,
      start_date: '2026-01-01',
      end_date: null,
      account_ids: '[]',
      included_category_ids: '[]',
      excluded_category_ids: '[]',
      count_balance_corrections: 0,
      count_loan_entries: 0,
      count_goal_deposits: 0,
      colour: null,
      is_pinned: 1,
      is_archived: 0,
      sort_order: 0,
      created_at: 5,
      updated_at: 5,
    };
    const limit = {
      budget_id: 'b1',
      category_id: 'c1',
      limit_amount: null,
      limit_share: 25,
      updated_at: 5,
    };
    const valid = makeValidEnvelope({
      data: makeValidData({ budgets: [budget], budget_category_limits: [limit] }),
    });
    const ok = validateBackupEnvelope(valid, { knownMigrationIds: valid.migrations });
    expect(ok.ok && ok.value.data.budgets).toEqual([budget]);
    expect(ok.ok && ok.value.data.budget_category_limits).toEqual([limit]);

    const badLimit = {
      ...valid,
      data: { ...valid.data, budget_category_limits: [{ ...limit, budget_id: '' }] },
    };
    const bad = validateBackupEnvelope(badLimit, { knownMigrationIds: valid.migrations });
    expect(bad.ok ? null : bad.error.code).toBe('invalid-row');
  });

  it('reads a saved report filter as a report state: good text passes, bad JSON and a bad state refuse', () => {
    const goodText = customReportStateJson({
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: EMPTY_REPORT_FILTER,
      view: DEFAULT_VIEW_SETTINGS,
    });
    const row = {
      id: 'r1',
      name: 'Q4',
      filter: goodText,
      sort_order: 0,
      created_at: 1,
      updated_at: 1,
    };
    const check = (over: Record<string, unknown>) =>
      validateBackupEnvelope(
        makeValidEnvelope({ data: makeValidData({ saved_reports: [{ ...row, ...over }] }) }),
      );
    const ok = check({});
    expect(ok.ok && ok.value.data.saved_reports).toEqual([row]);
    for (const bad of ['{not json', '{"version":99}', '', '[]']) {
      const result = check({ filter: bad });
      expect(result.ok ? null : result.error.code, bad).toBe('invalid-row');
    }
    const blank = check({ name: '' });
    expect(blank.ok ? null : blank.error.code).toBe('invalid-row');
  });

  it('validates a v1 envelope and strips unknown row fields', () => {
    const raw = makeValidEnvelope();
    const rawWithExtra = {
      ...raw,
      data: {
        ...raw.data,
        books: [{ ...raw.data.books[0], future_field: 'ignored' }],
        future_table: [{ id: 'x' }],
      },
    };

    const result = validateBackupEnvelope(rawWithExtra, {
      knownMigrationIds: ['0100-core', '0210-entries-categories'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.data.books[0]).not.toHaveProperty('future_field');
    expect(result.value.data).not.toHaveProperty('future_table');
  });

  it('treats missing newer synced tables as empty arrays', () => {
    const raw = makeValidEnvelope();
    const { custom_currencies: _omitted, ...olderTables } = raw.data;
    const result = validateBackupEnvelope({ ...raw, data: olderTables });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.data.custom_currencies).toEqual([]);
  });

  it('rejects files larger than 100 MB', () => {
    const raw = makeValidEnvelope();
    const result = validateBackupEnvelope(raw, { byteLength: MAX_BACKUP_BYTES + 1 });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('file-too-large');
    expect(result.error.message).toBe('file is larger than 100 MB');
  });

  it('rejects newer formatVersion or unknown migration ids', () => {
    const newerFormat = validateBackupEnvelope(makeValidEnvelope({ formatVersion: 2 }));
    expect(newerFormat.ok).toBe(false);
    if (!newerFormat.ok) {
      expect(newerFormat.error.code).toBe('unsupported-version');
      expect(newerFormat.error.message).toBe('backup was created by a newer version of Exospine');
    }

    const unknownMigration = validateBackupEnvelope(
      makeValidEnvelope({ migrations: ['0100-core', '9999-future'] }),
      { knownMigrationIds: ['0100-core', '0210-entries-categories'] },
    );
    expect(unknownMigration.ok).toBe(false);
    if (!unknownMigration.ok) {
      expect(unknownMigration.error.code).toBe('unsupported-version');
      expect(unknownMigration.error.message).toBe(
        'backup was created by a newer version of Exospine',
      );
    }
  });

  it('canonicalizes backup data deterministically regardless of key order', () => {
    const a = { b: 1, a: { d: 4, c: [3, { y: 2, x: 1 }] } };
    const b = { a: { c: [3, { x: 1, y: 2 }], d: 4 }, b: 1 };
    expect(canonicalizeBackupData(a)).toBe(canonicalizeBackupData(b));
    expect(canonicalizeBackupData(a)).toBe('{"a":{"c":[3,{"x":1,"y":2}],"d":4},"b":1}');
  });

  it('passes a good Entry and refuses it with one field changed to a bad value', () => {
    const valid = makeValidEnvelope();
    const read = (row: object) =>
      validateBackupEnvelope(
        { ...valid, data: { ...valid.data, entries: [row] } },
        { knownMigrationIds: valid.migrations },
      );

    expect(read(entry).ok).toBe(true);
    const cases: [string, unknown][] = [
      ['amount', '500'],
      ['amount', -500],
      ['occurred_on', '2026-02-30'],
    ];
    for (const [key, value] of cases) {
      const result = read({ ...entry, [key]: value });
      expect(result.ok ? null : result.error.code, `${key}=${String(value)}`).toBe('invalid-row');
    }
  });

  it('rejects invalid row types', () => {
    const raw = makeValidEnvelope({
      data: makeValidData({
        entries: [
          {
            id: 'e1',
            account_id: 'default',
            category_id: null,
            subcategory_id: null,
            kind: 'standard',
            direction: 'outflow',
            status: 'posted',
            // invalid runtime type
            amount: '100' as unknown as number,
            currency: 'CAD',
            occurred_on: '2026-12-14',
            time_of_day: null,
            title: 'Coffee',
            note: '',
            book_id: 'home',
            tax_rate_id: null,
            tax_label: null,
            tax_rate: null,
            tax_amount: null,
            tax_is_manual: 0,
            equivalent_amount: null,
            equivalent_currency: null,
            transfer_group: null,
            loan_id: null,
            goal_id: null,
            manual_budget_id: null,
            excluded_budget_ids: '[]',
            schedule_kind: null,
            due_on: null,
            repeat_every: null,
            repeat_unit: null,
            repeat_end_on: null,
            next_occurrence_created: 0,
            series_id: null,
            series_on: null,
            series_day: null,
            created_at: 1000,
            updated_at: 1000,
            tax_filing_id: null,
            goal_takes_out: 0,
            loan_interest_amount: null,
          },
        ],
      }),
    });

    const result = validateBackupEnvelope(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid-row');
  });

  it('catches broken Entry -> Account and Entry -> Book references', () => {
    const baseEntry = {
      id: 'e1',
      account_id: 'default',
      category_id: null,
      subcategory_id: null,
      kind: 'standard',
      direction: 'outflow',
      status: 'posted',
      amount: 500,
      currency: 'CAD',
      occurred_on: '2026-12-14',
      time_of_day: null,
      title: 'Lunch',
      note: '',
      book_id: 'home',
      tax_rate_id: null,
      tax_label: null,
      tax_rate: null,
      tax_amount: null,
      tax_is_manual: 0,
      equivalent_amount: null,
      equivalent_currency: null,
      transfer_group: null,
      loan_id: null,
      goal_id: null,
      manual_budget_id: null,
      excluded_budget_ids: '[]',
      schedule_kind: null,
      due_on: null,
      repeat_every: null,
      repeat_unit: null,
      repeat_end_on: null,
      next_occurrence_created: 0,
      series_id: null,
      series_on: null,
      series_day: null,
      created_at: 1000,
      updated_at: 1000,
      tax_filing_id: null,
      goal_takes_out: 0,
      loan_interest_amount: null,
    };

    expect(validateRestoredReferences(makeValidData({ entries: [baseEntry] })).ok).toBe(true);

    const missingAccount = validateRestoredReferences(
      makeValidData({ entries: [{ ...baseEntry, account_id: 'missing-acc' }] }),
    );
    expect(missingAccount.ok).toBe(false);

    const missingBook = validateRestoredReferences(
      makeValidData({ entries: [{ ...baseEntry, book_id: 'missing-book' }] }),
    );
    expect(missingBook.ok).toBe(false);
  });

  it('catches a Tax Filing whose Book is missing and names the filing', () => {
    const filing = {
      id: 'f1',
      period_start: '2026-07-01',
      period_end: '2026-09-30',
      filed_on: '2026-10-15',
      tax_label: null,
      book_id: null,
      note: null,
      created_at: 1000,
      updated_at: 1000,
      filed_figures: null,
    };
    for (const book_id of [null, 'home']) {
      const data = makeValidData({ tax_filings: [{ ...filing, book_id }] });
      expect(validateRestoredReferences(data).ok).toBe(true);
    }

    const result = validateRestoredReferences(
      makeValidData({ tax_filings: [{ ...filing, book_id: 'missing-book' }] }),
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'broken-reference',
        table: 'tax_filings',
        rowId: 'f1',
        message: 'Tax Filing "f1" references missing Book "missing-book"',
      },
    });
  });

  it.each(['period_start', 'period_end', 'filed_on'])(
    'refuses a Tax Filing whose %s is a date that does not exist',
    (field) => {
      const filing = {
        id: 'f1',
        period_start: '2028-02-01',
        period_end: '2028-02-29',
        filed_on: '2028-03-15',
        tax_label: null,
        book_id: null,
        note: null,
        created_at: 1000,
        updated_at: 1000,
        filed_figures: null,
      };
      const validate = (row: typeof filing) =>
        validateBackupEnvelope(makeValidEnvelope({ data: makeValidData({ tax_filings: [row] }) }));
      expect(validate(filing).ok).toBe(true);
      expect(validate({ ...filing, [field]: '2027-02-29' })).toEqual({
        ok: false,
        error: { code: 'invalid-row', message: 'Invalid row in "tax_filings"' },
      });
    },
  );

  it.each([undefined, null, 5, '', 'f1 ', ' f1', ' '])(
    'refuses a Tax Filing whose id is %j',
    (id) => {
      const filing = {
        period_start: '2026-07-01',
        period_end: '2026-09-30',
        filed_on: '2026-10-15',
        created_at: 1000,
        updated_at: 1000,
        filed_figures: null,
      };
      const validate = (value: unknown) => {
        const valid = makeValidEnvelope();
        const tax_filings = [{ ...filing, id: value }];
        return validateBackupEnvelope({ ...valid, data: { ...valid.data, tax_filings } });
      };
      expect(validate('f 1').ok).toBe(true);
      expect(validate(id)).toEqual({
        ok: false,
        error: { code: 'invalid-row', message: 'Invalid row in "tax_filings"' },
      });
    },
  );

  it('formats backup and safety-backup filenames', () => {
    const date = '2026-12-14' as CivilDate;
    expect(backupFilename('backup', date)).toBe('exospine-backup-2026-12-14.json');
    expect(backupFilename('safety-backup', date)).toBe('exospine-safety-backup-2026-12-14.json');
  });

  it('falls back restored primaryAccountId to restored Default Account when missing or closed', () => {
    const accounts = [
      {
        id: 'default',
        name: 'Cash',
        account_type: 'cash',
        last4: null,
        currency: 'CAD',
        default_book_id: 'home',
        colour: null,
        sort_order: 0,
        is_default: 1,
        is_closed: 0,
        created_at: 1000,
        updated_at: 1000,
      },
      {
        id: 'closed-acc',
        name: 'Old Card',
        account_type: 'credit-card',
        last4: '1234',
        currency: 'CAD',
        default_book_id: 'home',
        colour: null,
        sort_order: 1,
        is_default: 0,
        is_closed: 1,
        created_at: 1000,
        updated_at: 1000,
      },
      {
        id: 'open-acc',
        name: 'Checking',
        account_type: 'checking',
        last4: null,
        currency: 'CAD',
        default_book_id: 'home',
        colour: null,
        sort_order: 2,
        is_default: 0,
        is_closed: 0,
        created_at: 1000,
        updated_at: 1000,
      },
    ];

    expect(resolveRestoredPrimaryAccountId(accounts, 'open-acc' as AccountId)).toBe('open-acc');
    expect(resolveRestoredPrimaryAccountId(accounts, 'missing-acc' as AccountId)).toBe('default');
    expect(resolveRestoredPrimaryAccountId(accounts, 'closed-acc' as AccountId)).toBe('default');
    expect(resolveRestoredPrimaryAccountId(accounts, null)).toBe('default');

    // When Default Account is closed, fall back to first open account; when none open, null.
    const defaultClosed = accounts.map((a) => (a.is_default === 1 ? { ...a, is_closed: 1 } : a));
    expect(resolveRestoredPrimaryAccountId(defaultClosed, 'missing-acc' as AccountId)).toBe(
      'open-acc',
    );
    expect(resolveRestoredPrimaryAccountId([], null)).toBeNull();
  });

  it('allows exact 100 MB cap and rejects malformed envelopes and broken account book links', () => {
    const valid = makeValidEnvelope();
    expect(validateBackupEnvelope(valid, { byteLength: MAX_BACKUP_BYTES }).ok).toBe(true);
    expect(validateBackupEnvelope(null).ok).toBe(false);
    expect(validateBackupEnvelope({ ...valid, formatVersion: 0 }).ok).toBe(false);
    expect(validateBackupEnvelope({ ...valid, checksum: 'not-hex' }).ok).toBe(false);
    expect(validateBackupEnvelope({ ...valid, exportedAt: -1 }).ok).toBe(false);
    expect(validateBackupEnvelope({ ...valid, appVersion: '' }).ok).toBe(false);
    expect(validateBackupEnvelope({ ...valid, data: [] }).ok).toBe(false);

    const badAccountBook = validateRestoredReferences(
      makeValidData({
        accounts: [
          {
            id: 'default',
            name: 'Cash',
            account_type: 'cash',
            last4: null,
            currency: 'CAD',
            default_book_id: 'missing-book',
            colour: null,
            sort_order: 0,
            is_default: 1,
            is_closed: 0,
            created_at: 1000,
            updated_at: 1000,
          },
        ],
      }),
    );
    expect(badAccountBook.ok).toBe(false);
    if (!badAccountBook.ok) expect(badAccountBook.error.table).toBe('accounts');

    expect(canonicalizeBackupData({ b: undefined, a: [1, undefined, null] })).toBe(
      '{"a":[1,null,null]}',
    );
  });
});

describe('the Loan interest columns of a Backup (#793)', () => {
  const loan = {
    id: 'l1',
    name: 'Car',
    direction: 'borrowed',
    principal: 100000,
    currency: 'CAD',
    book_id: 'home',
    start_mode: 'none',
    plan_kind: 'flexible',
    monthly_payment_is_manual: 0,
    is_pinned: 1,
    is_archived: 0,
    sort_order: 0,
    ...stamps,
  };
  const read = (entryRow: object, loanRow: object, migrations: string[] = ['0100-core']) => {
    const data = { ...makeValidData(), entries: [entryRow], loans: [loanRow] };
    return validateBackupEnvelope(
      { ...makeValidEnvelope({ migrations }), data },
      { knownMigrationIds: ['0100-core'] },
    );
  };
  const rows = (result: ReturnType<typeof read>) =>
    result.ok ? [result.value.data.entries[0], result.value.data.loans[0]] : result.error;

  it('reads rows made before them as empty', () => {
    expect(rows(read(entry, loan))).toMatchObject([
      { loan_interest_amount: null },
      { interest_category_id: null, installment_payment_amount: null },
    ]);
  });

  it('keeps their values', () => {
    const loanValues = { interest_category_id: 'c1', installment_payment_amount: 25000 };
    const result = read({ ...entry, loan_interest_amount: 4667 }, { ...loan, ...loanValues });
    expect(rows(result)).toMatchObject([{ loan_interest_amount: 4667 }, loanValues]);
  });

  it('refuses a file that lists an unknown migration before it reads a row', () => {
    const badRow = { ...entry, loan_interest_amount: 'text' };
    expect(rows(read(badRow, loan))).toMatchObject({ code: 'invalid-row' });
    expect(rows(read(badRow, loan, ['0100-core', '0333-loan-interest']))).toMatchObject({
      code: 'unsupported-version',
    });
  });
});
