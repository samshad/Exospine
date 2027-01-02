import { describe, expect, it } from 'vitest';
import { detectCsvFormat, parseCsvRow, parseCsvText, type BankColumnMap } from '../index';
import { atRow, mustOk, usd } from './csv-import-plan-fixtures';

describe('detectCsvFormat', () => {
  it('knows a v1 file by its kind column', () => {
    const v1 = mustOk(
      parseCsvText('id,account,amount,currency,date,kind\n1,Cash,10.00,USD,2026-01-01,standard'),
    );
    expect(detectCsvFormat(v1).format).toBe('v1');
  });

  it('knows a pre-v1 file by its own columns', () => {
    const preV1 = mustOk(
      parseCsvText(
        'id,account,amount,currency,date,type,hst_rate,cad_value\n1,Cash,-10,USD,2026-01-01,repetitive,13,14',
      ),
    );
    expect(detectCsvFormat(preV1).format).toBe('pre-v1');
  });

  it('maps a bank file with one amount column', () => {
    const bankSingle = mustOk(
      parseCsvText('Date;Description;Amount;Debit/Credit\n01/02/2026;Coffee;4,50;Debit'),
    );
    const bankSingleDet = detectCsvFormat(bankSingle);
    expect(bankSingleDet.format).toBe('bank');
    expect(bankSingleDet.bankMap.dateColumn).toBe('Date');
    expect(bankSingleDet.bankMap.amountMode).toBe('single');
    expect(bankSingleDet.bankMap.amountColumn).toBe('Amount');
    expect(bankSingleDet.bankMap.directionColumn).toBe('Debit/Credit');
    expect(bankSingleDet.bankMap.titleColumn).toBe('Description');
    expect(bankSingleDet.bankMap.decimalComma).toBe(true);
  });

  it('maps a bank file with debit and credit columns', () => {
    const bankSplit = mustOk(
      parseCsvText('Posted Date,Memo,Debit,Credit,Category\n2026-01-02,Grocery,25.00,,Food'),
    );
    const bankSplitDet = detectCsvFormat(bankSplit);
    expect(bankSplitDet.format).toBe('bank');
    expect(bankSplitDet.bankMap.amountMode).toBe('split');
    expect(bankSplitDet.bankMap.dateColumn).toBe('Posted Date');
    expect(bankSplitDet.bankMap.debitColumn).toBe('Debit');
    expect(bankSplitDet.bankMap.creditColumn).toBe('Credit');
    expect(bankSplitDet.bankMap.categoryColumn).toBe('Category');
    expect(bankSplitDet.bankMap.decimalComma).toBe(false);
  });
});

describe('parseCsvRow', () => {
  function preV1Table() {
    const csv = [
      'id,account,amount,currency,date,title,type,paid,skipped,income,hst_rate,cad_value,book,pair_id,loan_id',
      'p1,Chequing,-113.00,USD,2026-01-10,Supplies,repetitive,false,,false,13,155.00,business,,loan-old',
      'p2,Chequing,0.00,CAD,2026-01-11,Zero Inflow,,,true,true,,99.00,personal,,',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    return { table };
  }

  it('works out the tax of a pre-v1 row from hst_rate', () => {
    const { table } = preV1Table();

    const r1 = mustOk(
      parseCsvRow(atRow(table.rows, 0), { headers: table.headers, format: 'pre-v1' }),
    );
    expect(r1.amount).toBe(11300);
    expect(r1.direction).toBe('outflow');
    expect(r1.status).toBe('scheduled');
    expect(r1.schedule.scheduleKind).toBe('repeating');
    expect(r1.taxLabel).toBe('HST');
    expect(r1.taxRate).toBe(13000);
    expect(r1.taxAmount).toBe(1300); // 11300 * 13 / 113 = 1300
    expect(r1.equivalentAmount).toBe(15500);
    expect(r1.equivalentCurrency).toBe('CAD');
    expect(r1.bookName).toBe('business');
    expect(r1.isPreV1BusinessKeyword).toBe(true);
    expect(r1.droppedLinks).toContain('loan_id');
  });

  it('keeps a zero-amount pre-v1 inflow, skipped, with no Equivalent in its own currency', () => {
    const { table } = preV1Table();

    const r2 = mustOk(
      parseCsvRow(atRow(table.rows, 1), { headers: table.headers, format: 'pre-v1' }),
    );
    expect(r2.amount).toBe(0);
    expect(r2.direction).toBe('inflow');
    expect(r2.status).toBe('skipped');
    expect(r2.equivalentAmount).toBeNull(); // dropped because entry currency is CAD
    expect(r2.equivalentCurrency).toBeNull();
    expect(r2.bookName).toBe('Home');
  });

  it('reads a bank row with one amount and a Debit/Credit word', () => {
    const singleCsv = 'Date,Description,Amount,Debit/Credit\n15/02/2026,Payroll,2500.00,Credit';
    const singleTable = mustOk(parseCsvText(singleCsv));
    const singleMap: BankColumnMap = {
      ...detectCsvFormat(singleTable).bankMap,
      dateFormat: 'DD/MM/YYYY',
    };
    const rSingle = mustOk(
      parseCsvRow(atRow(singleTable.rows, 0), {
        headers: singleTable.headers,
        format: 'bank',
        bankMap: singleMap,
        defaultCurrency: usd,
      }),
    );
    expect(rSingle.occurredOn).toBe('2026-02-15');
    expect(rSingle.amount).toBe(250000);
    expect(rSingle.direction).toBe('inflow');
    expect(rSingle.title).toBe('Payroll');
  });

  it('reads a bank row with a debit column and a decimal comma', () => {
    const splitCsv = 'Date;Title;Debit;Credit\n15/02/2026;Cafe;4,50;';
    const splitTable = mustOk(parseCsvText(splitCsv));
    const splitMap: BankColumnMap = {
      ...detectCsvFormat(splitTable).bankMap,
      dateFormat: 'DD/MM/YYYY',
    };
    const rSplit = mustOk(
      parseCsvRow(atRow(splitTable.rows, 0), {
        headers: splitTable.headers,
        format: 'bank',
        bankMap: splitMap,
        defaultCurrency: usd,
      }),
    );
    expect(rSplit.amount).toBe(450);
    expect(rSplit.direction).toBe('outflow');
  });

  function aliasTable() {
    const csv = [
      'id,account,account_type,amount,currency,date,kind,direction,status,category_name,subcategory_name,schedule_kind,attachments,goal_id',
      'v1,Card,credit_card,-20.00,USD,2026-03-01,balance correction,outflow,posted,Food,Coffee,recurring,file123,g-1',
      'v2,Card,digital_wallet,-50.00,USD,2026-03-02,loan principal,outflow,posted,,,,,',
      'v3,Card,digital_wallet,-50.00,USD,2026-03-03,loan_payment,outflow,posted,,,,,',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    return { table };
  }

  it('accepts other spellings of kind, account type and schedule, and counts an attachments cell it cannot read', () => {
    const { table } = aliasTable();

    const r1 = mustOk(parseCsvRow(atRow(table.rows, 0), { headers: table.headers, format: 'v1' }));
    expect(r1.accountType).toBe('credit-card');
    expect(r1.kind).toBe('balance-correction');
    expect(r1.categoryName).toBe('Food');
    expect(r1.subcategoryName).toBe('Coffee');
    expect(r1.schedule.scheduleKind).toBe('repeating');
    expect(r1.attachments).toEqual([]);
    expect(r1.attachmentsLeftOut).toBe(1);
    expect(r1.droppedLinks).not.toContain('goal_id');
    expect(r1.goalId).toBe('g-1');
    expect(r1.amount).toBe(2000);
  });

  it('refuses loan rows and never reads them as another kind', () => {
    const { table } = aliasTable();

    const r2 = parseCsvRow(atRow(table.rows, 1), { headers: table.headers, format: 'v1' });
    expect(r2).toEqual({ ok: false, error: 'Row 3: Loan entries are not supported yet' });

    const r3 = parseCsvRow(atRow(table.rows, 2), { headers: table.headers, format: 'v1' });
    expect(r3).toEqual({ ok: false, error: 'Row 4: Loan entries are not supported yet' });
  });

  function taxTable() {
    const csv = [
      'id,account,amount,currency,date,kind,tax_rate,tax_amount,tax_manual',
      ',Cash,-10.00,USD,2026-01-01,standard,13,11.00,',
      ',Cash,-10.00,USD,2026-01-01,standard,13,,',
      ',Cash,-10.00,USD,2026-01-01,standard,,1.00,',
      ',Cash,-10.00,USD,2026-01-01,standard,,1.00,true',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    return { table };
  }

  it('refuses each tax problem with its own text', () => {
    const { table } = taxTable();

    expect(parseCsvRow(atRow(table.rows, 0), { headers: table.headers, format: 'v1' })).toEqual({
      ok: false,
      error: 'Row 2: Tax is larger than the amount',
    });
    expect(parseCsvRow(atRow(table.rows, 1), { headers: table.headers, format: 'v1' })).toEqual({
      ok: false,
      error: 'Row 3: Tax rate without a tax amount',
    });
    expect(parseCsvRow(atRow(table.rows, 2), { headers: table.headers, format: 'v1' })).toEqual({
      ok: false,
      error: 'Row 4: Tax amount without a rate and not hand-entered',
    });
  });

  it('keeps a hand-entered tax amount with no rate', () => {
    const { table } = taxTable();

    const okRow = mustOk(
      parseCsvRow(atRow(table.rows, 3), { headers: table.headers, format: 'v1' }),
    );
    expect(okRow.taxAmount).toBe(100);
    expect(okRow.taxIsManual).toBe(true);
    expect(okRow.amount).toBe(1000);
  });
});
