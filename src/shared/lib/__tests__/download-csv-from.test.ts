import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as downloadMod from '../download-csv';
import { downloadCsvFrom, downloadCsvOrSay } from '../download-csv-from';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const FAILED = "Couldn't make the file. Nothing was downloaded.";
const file = (csv: string, count: number) => () => Promise.resolve({ csv, count });

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const spy = () => vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);

describe('downloadCsvFrom', () => {
  it('downloads the rows and says nothing', async () => {
    const download = spy();
    await downloadCsvFrom(file('a\n1\n', 1), 'x.csv', 'Nothing here.');
    expect(download.mock.calls).toEqual([['x.csv', 'a\n1\n']]);
    expect(toast).not.toHaveBeenCalled();
    expect(vi.mocked(toast.error).mock.calls).toEqual([]);
  });

  it('says its own text for an empty result, and no failure', async () => {
    const download = spy();
    await downloadCsvFrom(file('a\n', 0), 'x.csv', 'Nothing here.');
    expect(download).not.toHaveBeenCalled();
    expect(vi.mocked(toast).mock.calls).toEqual([['Nothing here.']]);
    expect(vi.mocked(toast.error).mock.calls).toEqual([]);
  });

  it('still makes the file of an empty result when no text is given', async () => {
    const download = spy();
    await downloadCsvFrom(file('a\n', 0), 'x.csv');
    expect(download.mock.calls).toEqual([['x.csv', 'a\n']]);
  });

  it('says so once when the read fails', async () => {
    const download = spy();
    await downloadCsvFrom(() => Promise.reject(new Error('disk')), 'x.csv', 'Nothing here.');
    expect(download).not.toHaveBeenCalled();
    expect(vi.mocked(toast.error).mock.calls).toEqual([[FAILED]]);
    expect(toast).not.toHaveBeenCalled();
  });

  it('says so once when the download is blocked', async () => {
    spy().mockImplementation(() => {
      throw new Error('blocked');
    });
    await downloadCsvFrom(file('a\n1\n', 1), 'x.csv', 'Nothing here.');
    expect(vi.mocked(toast.error).mock.calls).toEqual([[FAILED]]);
    downloadCsvOrSay('y.csv', 'a\n');
    expect(vi.mocked(toast.error).mock.calls).toEqual([[FAILED], [FAILED]]);
  });
});
