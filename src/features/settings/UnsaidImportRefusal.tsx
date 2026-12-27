import { useUnsaidImportRefusal } from './hooks/held-imports';

/**
 * A CSV import refused while no page shows its file joins the lasting messages (#700): nothing else
 * would tell of it. Shows nothing itself; mount it once, where those messages are held.
 */
export function UnsaidImportRefusal({
  add,
}: {
  readonly add: Parameters<typeof useUnsaidImportRefusal>[0];
}) {
  useUnsaidImportRefusal(add);
  return null;
}
