import { NoteField } from '@/components/domain';

import { EditableGroup } from '../EditableGroup';
import type { SectionViewProps } from './section-view';

/** The Entry's Note under More options (the frame draws the button and the summary). */
export function NoteSection(props: SectionViewProps<string>) {
  return (
    <EditableGroup view={props.view} field="note">
      <NoteField
        id="entry-note"
        value={props.slice}
        onChange={(note) => {
          props.setSlice(note);
        }}
      />
    </EditableGroup>
  );
}
