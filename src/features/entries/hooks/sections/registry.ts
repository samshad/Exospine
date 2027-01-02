import { AttachmentsSectionView } from './AttachmentsSectionView';
import { BudgetSectionView } from './BudgetSectionView';
import { GoalSectionView } from './GoalSectionView';
import { LoanSectionView } from './LoanSectionView';
import { EquivalentSection } from '../../components/sections/EquivalentSection';
import { NoteSection } from '../../components/sections/NoteSection';
import { ResolutionBar } from '../../components/sections/ResolutionBar';
import { ScheduleSection } from '../../components/sections/ScheduleSection';
import { TaxSection } from '../../components/sections/TaxSection';
import { attachmentsSection } from '../../model/sections/attachments';
import { budgetSection } from '../../model/sections/budget';
import { equivalentSection } from '../../model/sections/equivalent';
import { goalSection } from '../../model/sections/goal';
import { loanSection } from '../../model/sections/loan';
import { noteSection } from '../../model/sections/note';
import { resolutionSection } from '../../model/sections/resolution';
import { scheduleSection } from '../../model/sections/schedule';
import { taxSection } from '../../model/sections/tax';
import { type AnyEditorSection, section } from './editor-section';

/**
 * A section is its own files, one per layer it needs (`hooks/sections/`, `model/sections/`,
 * `components/sections/`), plus one line here, sorted A to Z, append only.
 * ADR 0027; docs/ROADMAP.md "The Entry editor".
 */
export const EDITOR_SECTIONS: readonly AnyEditorSection[] = [
  section(attachmentsSection, AttachmentsSectionView),
  section(budgetSection, BudgetSectionView),
  section(equivalentSection, EquivalentSection),
  section(goalSection, GoalSectionView),
  section(loanSection, LoanSectionView),
  section(noteSection, NoteSection),
  section(resolutionSection, ResolutionBar),
  section(scheduleSection, ScheduleSection),
  section(taxSection, TaxSection),
];
