import { describe, expect, it } from 'vitest';
import { detectCsvFormat, parseCsvText } from '../index';

function detect(header: string) {
  const table = parseCsvText(header);
  if (!table.ok) throw new Error(table.error);
  return detectCsvFormat(table.value);
}

describe('detectCsvFormat with a Type column', () => {
  it.each([
    'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
    'Date,Description,Type,Amount',
  ])('reads a bank file as bank: %s', (header) => {
    const detected = detect(header);
    expect(detected.format).toBe('bank');
    expect(detected.bankMap.directionColumn).toBe('Type');
  });

  it.each(['paid', 'hst_rate', 'hst_amount', 'hst_manual', 'cad_value'])(
    'still reads type together with %s as pre-v1',
    (marker) => {
      expect(detect(`date,title,amount,account,type,${marker}`).format).toBe('pre-v1');
    },
  );
});
