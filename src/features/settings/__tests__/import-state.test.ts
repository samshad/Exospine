import { CSV_LIMITS } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  advanceFromMap,
  backToMap,
  createInitialImportState,
  markImportDone,
  parseAndDetectFile,
  resetImportState,
  updateBankMap,
  updateImportOverrides,
  validateFileSize,
} from '../model/import-state';

const V1_CSV = [
  'id,account,account_last4,account_type,amount,currency,title,note,date,time,kind,direction,status,category name,subcategory name,category_kind,color,icon,emoji,book,tax_label,tax_rate,tax_amount,tax_manual,pre_tax_amount,equivalent_amount,equivalent_currency,pair_id,loan_id,goal_id,budget_id,excluded_budget_ids,schedule_kind,due_date,repeat_every,repeat_unit,repeat_end,next_created,series_id,series_date,series_day,attachments',
  'e1,Cash,,cash,12.50,USD,Lunch,,2026-12-01,,expense,outflow,posted,Dining,,expense,,,,,No tax,,,,,,',
].join('\n');

const PRE_V1_CSV = [
  'date,title,amount,currency,type,category,account,paid',
  '2026-12-01,Coffee,4.50,USD,expense,Dining,Cash,yes',
].join('\n');

const BANK_SINGLE_CSV = [
  'Date,Description,Amount,Direction,Category,Account',
  '2026-12-01,Coffee,-4.50,Debit,Dining,Checking',
].join('\n');

const BANK_SPLIT_CSV = ['Date;Merchant;Debit;Credit', '01/12/2026;Bakery;12,50;'].join('\n');

describe('import-state', () => {
  it('refuses files larger than 50 MB before parsing', () => {
    const err = validateFileSize(CSV_LIMITS.maxFileBytes + 1);
    expect(err).toBe('File is too large (maximum 50 MB).');
    expect(validateFileSize(CSV_LIMITS.maxFileBytes)).toBeNull();
  });

  it('refuses files with more than 200,000 data rows', () => {
    const header = 'Date,Description,Amount\n';
    const row = '2026-12-01,Item,1.00\n';
    const oversized = header + row.repeat(CSV_LIMITS.maxRows + 1);

    const next = parseAndDetectFile(createInitialImportState(), 'big.csv', oversized);
    expect(next.step).toBe('pick');
    expect(next.error).toContain('200,000');
  });

  it('refuses a file with an unclosed quote and names the row', () => {
    const csv = 'Date,Description,Amount\n2026-02-01,Tea,-1.00\n2026-02-02,"Bob,-5.00\n';
    const next = parseAndDetectFile(createInitialImportState(), 'bank.csv', csv);
    expect(next.step).toBe('pick');
    expect(next.table).toBeNull();
    expect(next.error).toBe(
      'Row 3 has a quote mark (") that is never closed. Fix that row in the file, then choose it again.',
    );
  });

  it('routes v1 and pre-v1 CSVs directly from pick to check', () => {
    const v1State = parseAndDetectFile(createInitialImportState(), 'export.csv', V1_CSV);
    expect(v1State.step).toBe('check');
    expect(v1State.format).toBe('v1');
    expect(v1State.error).toBeNull();

    const preV1State = parseAndDetectFile(createInitialImportState(), 'legacy.csv', PRE_V1_CSV);
    expect(preV1State.step).toBe('check');
    expect(preV1State.format).toBe('pre-v1');
  });

  it('routes bank CSVs to map with guessed columns and supports split/decimalComma/dateFormat edits', () => {
    const mapped = parseAndDetectFile(createInitialImportState(), 'bank.csv', BANK_SINGLE_CSV);
    expect(mapped.step).toBe('map');
    expect(mapped.format).toBe('bank');
    expect(mapped.bankMap?.amountMode).toBe('single');
    expect(mapped.bankMap?.dateColumn).toBe('Date');

    const splitState = parseAndDetectFile(createInitialImportState(), 'eu.csv', BANK_SPLIT_CSV);
    expect(splitState.step).toBe('map');
    expect(splitState.bankMap?.amountMode).toBe('split');
    expect(splitState.bankMap?.decimalComma).toBe(true);

    const edited = updateBankMap(splitState, { dateFormat: 'DD/MM/YYYY' });
    expect(edited.bankMap?.dateFormat).toBe('DD/MM/YYYY');

    const checked = advanceFromMap(edited);
    expect(checked.step).toBe('check');

    const back = backToMap(checked);
    expect(back.step).toBe('map');
  });

  it('prevents advancing from map when required columns are missing', () => {
    const mapped = parseAndDetectFile(createInitialImportState(), 'bank.csv', BANK_SINGLE_CSV);
    const incomplete = updateBankMap(mapped, { dateColumn: null });
    const attempted = advanceFromMap(incomplete);
    expect(attempted.step).toBe('map');
    expect(attempted.error).toBeTruthy();
  });

  it('keeps every choice after Back and Continue with no change of the mapping (#700)', () => {
    const chosen = {
      duplicateChoices: { '2:cash': 'skip' },
      categoryKinds: { dining: 'income' },
    } as const;
    const mapped = parseAndDetectFile(createInitialImportState(), 'bank.csv', BANK_SINGLE_CSV);
    const checked = updateImportOverrides(advanceFromMap(mapped), chosen);

    expect(advanceFromMap(backToMap(checked)).overrides).toEqual(checked.overrides);
    expect(checked.overrides).toMatchObject(chosen);
  });

  it('drops only the duplicate choices after any change of the mapping (#700, #748)', () => {
    const kept = { categoryKinds: { dining: 'income' } } as const;
    const mapped = parseAndDetectFile(createInitialImportState(), 'bank.csv', BANK_SINGLE_CSV);
    const checked = updateImportOverrides(advanceFromMap(mapped), {
      ...kept,
      duplicateChoices: { '2:cash': 'skip' },
    });

    for (const change of [{ noteColumn: 'Description' }, { dateFormat: 'DD/MM/YYYY' }] as const) {
      const again = advanceFromMap(updateBankMap(backToMap(checked), change));
      expect(again.step).toBe('check');
      expect(again.overrides).toMatchObject(kept);
      expect(Object.keys(again.overrides.duplicateChoices ?? {})).toEqual([]);
    }
  });

  it('starts another file with no choices (#700, #748)', () => {
    const mapped = parseAndDetectFile(createInitialImportState(), 'bank.csv', BANK_SINGLE_CSV);
    const checked = updateImportOverrides(advanceFromMap(mapped), {
      duplicateChoices: { '2:cash': 'skip' },
      categoryKinds: { dining: 'income' },
    });

    expect(parseAndDetectFile(checked, 'next.csv', V1_CSV).overrides).toEqual({});
  });

  it('stores overrides, transitions to done, and resets cleanly', () => {
    const v1State = parseAndDetectFile(createInitialImportState(), 'export.csv', V1_CSV);
    const withOverrides = updateImportOverrides(v1State, {
      categoryKinds: { dining: 'income' },
    });
    expect(withOverrides.overrides.categoryKinds).toEqual({ dining: 'income' });

    const done = markImportDone(withOverrides, { added: 1, skipped: 0 });
    expect(done.step).toBe('done');
    expect(done.savedSummary).toEqual({ added: 1, skipped: 0 });

    const reset = resetImportState();
    expect(reset.step).toBe('pick');
    expect(reset.table).toBeNull();
  });
});
