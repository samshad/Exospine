import type { EntryTaxState } from '@/domain';
import { TaxPart } from '@/components/domain/tax/TaxPart';

import { amountOf } from '../../model/sections/loan';
import { shownPick, stepsAside } from '../../model/sections/tax';
import { EditableGroup } from '../EditableGroup';
import type { SectionViewProps } from './section-view';

/**
 * The Tax section (03 §2.3.2): the rate chips, the Custom % field and the figures the amount
 * holds. Hidden on a loan row, on a stored Entry that is not a plain one, and with Tax off.
 */
export function TaxSection(props: SectionViewProps<EntryTaxState>) {
  const { slice, errors, view, ctx, core } = props;
  if (stepsAside(slice, ctx)) return null;
  // With Tax off an error shows the section; it stays while the person fixes the tax in it.
  if (ctx.taxEnabled !== true && Object.keys(errors).length === 0 && !slice.touched) return null;
  return (
    <EditableGroup view={view} field="tax">
      <TaxPart
        slice={slice}
        setSlice={(next) => {
          props.setSlice(next);
        }}
        pick={shownPick(slice, core, ctx)}
        amount={amountOf(core, ctx)}
        income={core.form === 'entry' && core.core.mode === 'income'}
        currency={ctx.currency}
        marks={ctx.marks}
        settings={ctx.settings}
        rates={ctx.taxRates ?? []}
        errors={errors}
      />
    </EditableGroup>
  );
}
