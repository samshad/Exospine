import {
  type CurrencyCode,
  type CustomCurrency,
  ISO_REGISTRY,
  parseCurrencyCode,
  utcMillis,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { type SqlFragment, upsertStamp } from './sql-fragment';
import { CUSTOM_CURRENCY_COLUMNS } from './table-columns';

export interface StoredCustomCurrency extends CustomCurrency {
  readonly id: string;
  readonly code: CurrencyCode;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

export interface UpsertCustomCurrencyInput {
  readonly id: string;
  readonly code: CurrencyCode;
  readonly name: string;
  readonly symbol: string;
  readonly exponent: number;
}

interface CustomCurrencyRow extends Record<string, SqlValue> {
  id: string;
  code: string;
  name: string;
  symbol: string;
  exponent: number;
  created_at: number;
  updated_at: number;
}

/**
 * Codes come back in capitals. A hand-made Backup can hold `PTS` and `pts`: the order is by the
 * stored code, byte for byte and UNIQUE, so of these two `PTS` is first, and the order is the
 * same at every start.
 */
export async function listCustomCurrencies(client: ReadClient): Promise<StoredCustomCurrency[]> {
  // The times are read as REAL: a hand-made Backup can hold one too big for the engine to give
  // back as a whole number, and a failed read of this list keeps the app shut.
  const columns = CUSTOM_CURRENCY_COLUMNS.map((column) =>
    column === 'created_at' || column === 'updated_at'
      ? `CAST(${column} AS REAL) AS ${column}`
      : column,
  );
  const rows = await client.query<CustomCurrencyRow>(
    `SELECT ${columns.join(', ')} FROM custom_currencies ORDER BY code ASC`,
  );
  const out: StoredCustomCurrency[] = [];
  for (const row of rows) {
    const code = parseCurrencyCode(row.code);
    if (!code.ok) continue;
    out.push({
      id: row.id,
      code: code.value,
      name: row.name,
      symbol: row.symbol,
      exponent: row.exponent,
      createdAt: utcMillis(row.created_at),
      updatedAt: utcMillis(row.updated_at),
    });
  }
  return out;
}

/** A stored code as it is compared: in capitals, without spaces round it. */
const spelled = (code: string): string => `upper(trim(${code}))`;

/** The built-in currencies whose decimals are not 2, as `{"<code>": decimals}`. */
const BUILT_IN_DECIMALS = JSON.stringify(
  Object.fromEntries(
    ISO_REGISTRY.all()
      .filter((info) => info.exponent !== 2)
      .map((info) => [info.code, info.exponent]),
  ),
);

/**
 * The decimals of the currency `code`: the SQL twin of `currencyLookup` over `registryWithFallback`.
 * A stored Custom Currency first, then the built-in one, then 2.
 */
export function decimalsOf(code: SqlFragment): SqlFragment {
  return {
    sql: `COALESCE((SELECT exponent FROM custom_currencies
        WHERE ${spelled('code')} = ${spelled(code.sql)} AND exponent BETWEEN 0 AND 8
        ORDER BY code LIMIT 1),
      (SELECT value FROM json_each(?) WHERE key = ${spelled(code.sql)}), 2)`,
    params: [...code.params, BUILT_IN_DECIMALS, ...code.params],
  };
}

/**
 * Every place where money or a setting can be in the currency `code` (a SQL expression), one
 * `FROM` each. The guard of the edit and of the delete and the count on the screen are all made
 * from this list. In a deleted item only a currency field counts, never a title or a name that
 * reads like the code. A Tax Filing's kept figures count too: they are Minor Units, and would
 * read as another amount under other decimals. Both sides are compared as `spelled` gives them,
 * so that `pts` and `PTS` are one currency, whichever side holds which.
 */
const currencyUses = (code: string): readonly string[] => {
  const holds = (column: string): string => `${spelled(column)} = ${spelled(code)}`;
  return [
    `accounts WHERE ${holds('currency')}`,
    `entries WHERE ${holds('currency')} OR ${holds('equivalent_currency')}`,
    `goals WHERE ${holds('currency')}`,
    `budgets WHERE ${holds('currency')}`,
    `loans WHERE ${holds('currency')}`,
    `synced_settings WHERE key = 'mainCurrency' AND ${holds('value')}`,
    `recently_deleted WHERE ${holds('currency')} OR EXISTS (SELECT 1
    FROM json_tree(CASE WHEN json_valid(rows_json) THEN rows_json ELSE '[]' END) AS field
    WHERE field.key IN ('currency', 'equivalent_currency') AND ${holds('field.atom')})`,
    `tax_filings WHERE EXISTS (SELECT 1
    FROM json_tree(CASE WHEN json_valid(filed_figures) THEN filed_figures ELSE '[]' END) AS field
    WHERE field.key = 'currency' AND ${holds('field.atom')})`,
  ];
};

export const CURRENCY_IN_USE = `(${currencyUses('custom_currencies.code')
  .map((from) => `EXISTS (SELECT 1 FROM ${from})`)
  .join(' OR ')})`;

const CURRENCY_USE_COUNT = `SELECT ${currencyUses('asked.code')
  .map((from) => `(SELECT COUNT(*) FROM ${from})`)
  .join(' + ')} AS count FROM (SELECT ? AS code) AS asked`;

const UPSERT = 'INSERT INTO custom_currencies';

/** The edit among the statements of a change that waits; a waiting delete can hold one too. */
export const currencyEditOf = (waiting: readonly Statement[]): Statement[] =>
  waiting.filter(({ sql }) => sql.startsWith(UPSERT));

/**
 * A used currency keeps its code and decimal places (02 §4.17); the dialog's disabled inputs are
 * the visible half.
 */
export function upsertCustomCurrencyStatement(
  input: UpsertCustomCurrencyInput,
  now: UtcMillis,
): Statement {
  return {
    sql: `${UPSERT} (${CUSTOM_CURRENCY_COLUMNS.join(', ')})
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        code = CASE WHEN ${CURRENCY_IN_USE} THEN custom_currencies.code ELSE excluded.code END,
        name = excluded.name,
        symbol = excluded.symbol,
        exponent = CASE WHEN ${CURRENCY_IN_USE} THEN custom_currencies.exponent ELSE excluded.exponent END,
        ${upsertStamp('custom_currencies')}`,
    params: [input.id, input.code, input.name, input.symbol, input.exponent, now, now],
  };
}

/** How many rows use `code`: one Entry or deleted item counts once. */
export async function countCustomCurrencyUsage(
  client: ReadClient,
  code: CurrencyCode,
): Promise<number> {
  const rows = await client.query<{ count: number }>(CURRENCY_USE_COUNT, [code]);
  return rows[0]?.count ?? 0;
}
