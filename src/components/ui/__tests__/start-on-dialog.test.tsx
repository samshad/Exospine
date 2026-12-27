import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '../dialog';
import { Sheet, SheetContent, SheetTitle } from '../sheet';
import { startOnDialog } from '../start-on-dialog';

const BOXES = [
  { name: 'dialog', Root: Dialog, Content: DialogContent, Title: DialogTitle },
  { name: 'sheet', Root: Sheet, Content: SheetContent, Title: SheetTitle },
];

it.each(BOXES)('a $name that asks for it starts on itself', ({ Root, Content, Title }) => {
  render(
    <Root open>
      <Content aria-describedby={undefined} onOpenAutoFocus={startOnDialog}>
        <Title>Pick</Title>
        <input aria-label="Search" />
      </Content>
    </Root>,
  );
  expect(screen.getByRole('dialog', { name: 'Pick' })).toHaveFocus();
});

it.each(BOXES)(
  'a $name with a form still starts in its first field',
  ({ Root, Content, Title }) => {
    render(
      <Root open>
        <Content aria-describedby={undefined}>
          <Title>Edit</Title>
          <input aria-label="Name" />
        </Content>
      </Root>,
    );
    expect(screen.getByLabelText('Name')).toHaveFocus();
  },
);
