import { SelectField } from '@/components/domain';
import { SelectItem } from '@/components/ui/select';

import type { ClosePlanItemData } from '../model/close-account-data';

/** One waiting Entry: its title, "[amount], due [date]" and Move to / Stop (03 §2.4.3). */
export function ClosePlanItem({ item, disabled }: { item: ClosePlanItemData; disabled: boolean }) {
  return (
    <SelectField
      label={item.title}
      description={item.detail}
      placeholder={item.title}
      value={item.value}
      onValueChange={item.choose}
      disabled={disabled}
    >
      {item.options.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </SelectField>
  );
}
