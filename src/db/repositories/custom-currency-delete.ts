import { deleteMarker, type UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { CURRENCY_IN_USE } from './custom-currency-repository';
import { guardedMarkerStatement } from './marker-statements';

/**
 * Removes an unused currency with its `custom_currencies` Delete Marker, in one batch. Both hold
 * off while the currency is in use; the marker comes first, because it reads the live row.
 */
export function deleteCustomCurrencyStatements(id: string, now: UtcMillis): Statement[] {
  const unused = `FROM custom_currencies WHERE id = ? AND NOT ${CURRENCY_IN_USE}`;
  return [
    guardedMarkerStatement(
      deleteMarker('custom-currency', { table: 'custom_currencies', id, updatedAt: now }, now),
      now,
      unused,
      [id],
    ),
    { sql: `DELETE ${unused}`, params: [id] },
  ];
}
