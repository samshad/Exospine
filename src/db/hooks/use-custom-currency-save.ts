import { validateCustomCurrency } from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  listCustomCurrencies,
  type StoredCustomCurrency,
  upsertCustomCurrencyStatement,
} from '../repositories/custom-currency-repository';
import { saveKeys } from '../save/save-keys';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

export interface SaveCustomCurrencyInput {
  readonly id?: string | undefined;
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly exponent: number;
}

/**
 * Creates or updates a Custom Currency after domain validation. The result is the row as it is
 * stored: a used currency keeps its old code and decimal places without an error, so compare them
 * with what was asked. `onLate` and `onUnchecked` are those of `useReadThenWrite`.
 */
export function useSaveCustomCurrency(
  onLate?: (stored: StoredCustomCurrency, input: SaveCustomCurrencyInput) => void,
  onUnchecked?: () => void,
): UseMutationResult<StoredCustomCurrency, DbError, SaveCustomCurrencyInput> {
  return useReadThenWrite(
    async (client, input: SaveCustomCurrencyInput, now) => {
      const existing = await listCustomCurrencies(client);
      const others = input.id === undefined ? existing : existing.filter((c) => c.id !== input.id);
      const valid = validateCustomCurrency(input, others);
      if (!valid.ok) throw new Error(valid.error);
      const id = input.id ?? newId();
      const current = existing.find((c) => c.id === id);
      const record: StoredCustomCurrency = {
        id,
        code: valid.value.code,
        name: valid.value.name,
        symbol: valid.value.symbol,
        exponent: valid.value.exponent,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
      return {
        key: saveKeys.customCurrency(id),
        statements: [upsertCustomCurrencyStatement(record, now)],
        result: record,
      };
    },
    // `entries` covers the usage count, so a dialog learns that its currency is used now.
    [queryKeys.customCurrencies, queryKeys.entries],
    async (client, _input, planned, { again }) => {
      const rows = await again(() => listCustomCurrencies(client));
      return rows.find((c) => c.id === planned.id) ?? planned;
    },
    onLate &&
      ((stored, _saidUnchecked, input) => {
        onLate(stored, input);
      }),
    onUnchecked,
  );
}
