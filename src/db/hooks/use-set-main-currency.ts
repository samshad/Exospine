import type { CurrencyCode } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { setMainCurrencyStatement } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';

/** Updates `mainCurrency` in `synced_settings` without onboarding side-effects. */
export function useSetMainCurrency(): UseMutationResult<void, DbError, CurrencyCode> {
  return usePlannedWrite(
    (code, now) => voidWrite(saveKeys.mainCurrency, [setMainCurrencyStatement(code, now)]),
    [queryKeys.mainCurrency],
  );
}
