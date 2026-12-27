import { EditableGroup } from '../EditableGroup';
import { EquivalentField } from '../EquivalentField';
import type { EquivalentDraft } from '@/domain';

import type { SectionViewProps } from './section-view';

/**
 * The Equivalent under Amount. Shown for a foreign-currency Entry, and whenever it holds
 * something (say after a switch to a Main-Currency Account), so a hidden value never blocks
 * Save unseen.
 */
export function EquivalentSection(props: SectionViewProps<EquivalentDraft>) {
  const { slice, errors, view, ctx } = props;
  const show =
    (ctx.mainCurrency !== null && ctx.currency.code !== ctx.mainCurrency) ||
    slice.amountText !== '' ||
    slice.currency !== null;
  if (!show) return null;
  return (
    <EditableGroup view={view} field="equivalent">
      <EquivalentField
        value={slice}
        onChange={(next) => {
          props.setSlice(next);
        }}
        entryCurrency={ctx.currency}
        choices={ctx.currencyChoices}
        mainCurrency={ctx.mainCurrency ?? ctx.currency.code}
        {...(errors.equivalent === undefined ? {} : { error: errors.equivalent })}
      />
    </EditableGroup>
  );
}
