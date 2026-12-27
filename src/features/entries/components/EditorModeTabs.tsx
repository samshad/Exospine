import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import type { EditorView } from '../model/entry-editor-mode';
import { EditableGroup } from './EditableGroup';

export type EditorTabMode = 'expense' | 'income' | 'transfer';

export interface EditorModeTabsProps {
  value: EditorTabMode;
  /** Offers the Transfer tab; the Entry form leaves it out where Transfer is not offered. */
  showTransfer: boolean;
  onChange: (mode: EditorTabMode) => void;
  /** When given, the tabs are read-only unless this view lets the Mode be edited. */
  view?: EditorView;
}

function tabMode(value: string): EditorTabMode | null {
  return value === 'expense' || value === 'income' || value === 'transfer' ? value : null;
}

/** The Expense, Income and Transfer tabs that open both editors. */
export function EditorModeTabs({ value, showTransfer, onChange, view }: EditorModeTabsProps) {
  const tabs = (
    <Tabs
      value={value}
      onValueChange={(next) => {
        const mode = tabMode(next);
        if (mode !== null) onChange(mode);
      }}
    >
      <TabsList>
        <TabsTrigger value="expense">Expense</TabsTrigger>
        <TabsTrigger value="income">Income</TabsTrigger>
        {showTransfer && <TabsTrigger value="transfer">Transfer</TabsTrigger>}
      </TabsList>
    </Tabs>
  );
  return view === undefined ? (
    tabs
  ) : (
    <EditableGroup view={view} field="mode">
      {tabs}
    </EditableGroup>
  );
}
