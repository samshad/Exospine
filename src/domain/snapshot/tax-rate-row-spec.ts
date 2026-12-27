import type { RowSpec } from './backup-row-fields';

/** A `tax_rates` Backup row (02 §2.10): the rate is stored in thousandths of a percent. */
export const TAX_RATE_ROW_SPEC: RowSpec = {
  id: 'nonEmptyText',
  name: 'text',
  label: 'text',
  rate: 'taxRate',
  is_default: 'int',
  is_archived: 'int',
  sort_order: 'int',
  created_at: 'int',
  updated_at: 'int',
};
