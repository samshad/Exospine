import type { BankColumnMap } from '../index';

/**
 * Short bank files as real banks write them, with made-up people and amounts. `source` names the
 * public page a layout was copied from, or says `from memory` when none was opened.
 */
export interface BankLayout {
  readonly bank: string;
  readonly source: string;
  readonly currency: string;
  readonly lines: readonly string[];
  /** What the person picks by hand, where the header names are not known ones. */
  readonly picks?: Partial<BankColumnMap>;
  /** Date, Minor Units, direction. */
  readonly entries: readonly (readonly [string, number, 'inflow' | 'outflow'])[];
}

export const LAYOUTS: readonly BankLayout[] = [
  {
    bank: 'United States: one signed amount and a running balance',
    source: 'from memory',
    currency: 'USD',
    lines: [
      'Date,Description,Amount,Running Bal.',
      '03/13/2026,GROCERY STORE,"-84.17","2,915.83"',
      '03/27/2026,PAYROLL DEPOSIT,"2,450.00","5,365.83"',
    ],
    entries: [
      ['2026-03-13', 8417, 'outflow'],
      ['2026-03-27', 245000, 'inflow'],
    ],
  },
  {
    bank: 'Germany: semicolons, decimal commas, dotted dates',
    source: 'from memory',
    currency: 'EUR',
    lines: [
      'Date;Payee;Amount;Currency',
      '13.03.2026;Stadtwerke;-1.234,56;EUR',
      '27.03.2026;Gehalt;3.500,00;EUR',
    ],
    entries: [
      ['2026-03-13', 123456, 'outflow'],
      ['2026-03-27', 350000, 'inflow'],
    ],
  },
  {
    bank: 'Switzerland: semicolons, apostrophe groups, debit and credit',
    source: 'from memory',
    currency: 'CHF',
    lines: [
      'Date;Description;Debit;Credit;Balance',
      "13.03.2026;Rent;1'850.00;;4'150.00",
      "27.03.2026;Salary;;6'200.00;10'350.00",
    ],
    entries: [
      ['2026-03-13', 185000, 'outflow'],
      ['2026-03-27', 620000, 'inflow'],
    ],
  },
  {
    bank: 'India: lakh groups, day first',
    source: 'from memory',
    currency: 'INR',
    lines: [
      'Date,Description,Debit,Credit,Balance',
      '13/03/2026,UPI-ELECTRICITY,"2,340.00",,"1,97,660.00"',
      '27/03/2026,NEFT SALARY,,"1,25,000.00","3,22,660.00"',
    ],
    entries: [
      ['2026-03-13', 234000, 'outflow'],
      ['2026-03-27', 12500000, 'inflow'],
    ],
  },
  {
    bank: 'Japan: yen without decimals, withdrawal and deposit',
    source: 'from memory',
    currency: 'JPY',
    lines: [
      'Date,Description,Withdrawal,Deposit,Balance',
      '2026/03/13,ELECTRIC,"8,450",,"291,550"',
      '2026/03/27,SALARY,,"320,000","611,550"',
    ],
    entries: [
      ['2026-03-13', 8450, 'outflow'],
      ['2026-03-27', 320000, 'inflow'],
    ],
  },
  {
    bank: 'Kuwait: three decimals, debit and credit',
    source: 'from memory',
    currency: 'KWD',
    lines: [
      'Date,Description,Debit,Credit,Balance',
      '13/03/2026,Supermarket,12.750,,"1,487.250"',
      '27/03/2026,Salary,,"1,250.000","2,737.250"',
    ],
    entries: [
      ['2026-03-13', 12750, 'outflow'],
      ['2026-03-27', 1250000, 'inflow'],
    ],
  },
  {
    bank: 'Germany: lines above German names, commas in the purpose',
    source: 'from memory',
    currency: 'EUR',
    lines: [
      'Konto;DE00 0000 0000',
      'Kontostand;1.000,00 EUR',
      'Buchungstag;Verwendungszweck;Betrag',
      '13.03.2026;Miete, Nebenkosten, Strom, Maerz;-850,00',
      '27.03.2026;Gehalt;3.500,00',
    ],
    picks: {
      dateColumn: 'Buchungstag',
      amountColumn: 'Betrag',
      decimalComma: true,
      unsignedAs: 'inflow',
    },
    entries: [
      ['2026-03-13', 85000, 'outflow'],
      ['2026-03-27', 350000, 'inflow'],
    ],
  },
  {
    bank: 'United States: a title wider than the table, then a balance line',
    source: 'from memory',
    currency: 'USD',
    lines: [
      'Account,Checking,Statement,March',
      'Ending balance,"5,365.83"',
      'Date,Description,Amount',
      '03/13/2026,GROCERY STORE,-84.17',
      '03/27/2026,PAYROLL DEPOSIT,2450.00',
    ],
    entries: [
      ['2026-03-13', 8417, 'outflow'],
      ['2026-03-27', 245000, 'inflow'],
    ],
  },
  {
    bank: 'United Kingdom: rows with one more cell than the names',
    source: 'from memory',
    currency: 'GBP',
    lines: ['Date,Description,Amount', '13/03/2026,COUNCIL TAX,-142.00,REF 0001'],
    entries: [['2026-03-13', 14200, 'outflow']],
  },
  {
    bank: 'United States: no header row at all',
    source: 'from memory',
    currency: 'USD',
    lines: [
      '"03/13/2026","-84.17","*","","GROCERY STORE"',
      '"03/27/2026","2450.00","*","","PAYROLL DEPOSIT"',
    ],
    picks: {
      dateColumn: 'Column 1 (03/13/2026)',
      amountColumn: 'Column 2 (-84.17)',
      unsignedAs: 'inflow',
    },
    entries: [
      ['2026-03-13', 8417, 'outflow'],
      ['2026-03-27', 245000, 'inflow'],
    ],
  },
  {
    bank: 'India: the amount says CR or DR itself',
    source: 'from memory',
    currency: 'INR',
    lines: [
      'Date,Narration,Amount',
      '13/03/2026,UPI SHOP,450.00 Dr',
      '27/03/2026,SALARY,"9,000.00 Cr"',
    ],
    entries: [
      ['2026-03-13', 45000, 'outflow'],
      ['2026-03-27', 900000, 'inflow'],
    ],
  },
  {
    bank: 'Sweden: a minus after the amount, and kr',
    source: 'from memory',
    currency: 'SEK',
    lines: ['Date;Description;Amount', '2026-03-13;Butik;84,17- kr', '2026-03-27;Lön;2 450,00 kr'],
    picks: { unsignedAs: 'inflow' },
    entries: [
      ['2026-03-13', 8417, 'outflow'],
      ['2026-03-27', 245000, 'inflow'],
    ],
  },
  {
    bank: 'Germany: two-digit years',
    source: 'from memory',
    currency: 'EUR',
    lines: [
      'Buchungstag;Verwendungszweck;Betrag',
      '13.03.26;Miete;-850,00',
      '27.03.26;Gehalt;3.500,00',
    ],
    picks: {
      dateColumn: 'Buchungstag',
      amountColumn: 'Betrag',
      decimalComma: true,
      dateFormat: 'DD.MM.YYYY',
      unsignedAs: 'inflow',
    },
    entries: [
      ['2026-03-13', 85000, 'outflow'],
      ['2026-03-27', 350000, 'inflow'],
    ],
  },
  {
    bank: 'United Kingdom: a named month and a two-digit year',
    source: 'from memory',
    currency: 'GBP',
    lines: ['Date,Description,Amount', '13-Mar-26,COUNCIL TAX,-142.00'],
    entries: [['2026-03-13', 14200, 'outflow']],
  },
  {
    bank: 'India: a date written without separators',
    source: 'from memory',
    currency: 'INR',
    lines: ['Date,Narration,Amount', '20260313,UPI SHOP,-450.00'],
    entries: [['2026-03-13', 45000, 'outflow']],
  },
  {
    bank: 'United States: a time after the date',
    source: 'from memory',
    currency: 'USD',
    lines: ['Date,Description,Amount', '03/13/2026 2:05 PM,GROCERY STORE,-84.17'],
    entries: [['2026-03-13', 8417, 'outflow']],
  },
];
