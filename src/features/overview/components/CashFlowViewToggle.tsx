import { cn } from 'cn';
import { useRef } from 'react';

import {
  CASH_FLOW_VIEW_LABEL,
  CASH_FLOW_VIEW_OPTIONS,
  type CashFlowView,
  viewAfterKey,
} from '../model/cash-flow-view';

/**
 * The two views as two buttons that wrap on a narrow card. Only the shown view is a tab stop;
 * the arrow keys, Home and End move focus to another view and select it.
 */
export function CashFlowViewToggle({
  view,
  onChange,
}: {
  view: CashFlowView;
  onChange: (view: CashFlowView) => void;
}) {
  const buttons = useRef(new Map<CashFlowView, HTMLButtonElement>());
  return (
    <div role="group" aria-label={CASH_FLOW_VIEW_LABEL} className="flex flex-wrap gap-2">
      {CASH_FLOW_VIEW_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          ref={(node) => {
            if (node === null) buttons.current.delete(option.value);
            else buttons.current.set(option.value, node);
          }}
          aria-pressed={view === option.value}
          tabIndex={view === option.value ? 0 : -1}
          onClick={() => {
            onChange(option.value);
          }}
          onKeyDown={(event) => {
            const next = viewAfterKey(view, event.key);
            if (next === null) return;
            event.preventDefault();
            onChange(next);
            buttons.current.get(next)?.focus();
          }}
          className={cn(
            'rounded-md border px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
            view === option.value ? 'bg-primary text-primary-foreground' : 'bg-card',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
