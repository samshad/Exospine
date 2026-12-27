import * as downloadMod from '@/shared/lib/download-csv';
import { renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useViewCsv } from '../hooks/use-view-csv';

vi.mock('sonner', () => ({ toast: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(toast).mockClear();
});

function click(rows: string | null, status: 'loading' | 'ready' | 'error') {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  const { result } = renderHook(() => useViewCsv(rows, 'file.csv', status));
  result.current.download();
  return { csv: result.current, download };
}

describe('useViewCsv', () => {
  it.each(['loading', 'error'] as const)('does nothing and reports busy while %s', (status) => {
    const { csv, download } = click(null, status);
    expect(csv.busy).toBe(true);
    expect(download).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('says there is nothing to download for a loaded, empty view', () => {
    const { csv, download } = click(null, 'ready');
    expect(csv.busy).toBe(false);
    expect(download).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith('Nothing to download for this period.');
  });

  it('saves the rows of a loaded view', () => {
    const { download } = click('a,b\n', 'ready');
    expect(download).toHaveBeenCalledWith('file.csv', 'a,b\n');
  });
});
