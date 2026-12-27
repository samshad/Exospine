import { useState } from 'react';

import type { BreakdownFilter, BreakdownPick } from '../model/breakdown-card';

/** The breakdown filter of one Budget period; it resets when `key` (Budget and period) changes (story 99). */
export function useBreakdownSlice(key: string): BreakdownFilter {
  const [state, setState] = useState<{ key: string; pick: BreakdownPick | null }>({
    key,
    pick: null,
  });
  const selected = state.key === key ? state.pick : null;
  return {
    selected,
    onSelect: (row) => {
      const same = row !== null && selected?.rowKey === row.key;
      setState({
        key,
        pick: row === null || same ? null : { rowKey: row.key, name: row.name, slice: row.slice },
      });
    },
  };
}
