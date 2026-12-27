import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '../tabs';

describe('TabsContent', () => {
  it('takes the focus after its tab, with a mark of its own', async () => {
    render(
      <Tabs defaultValue="tax">
        <TabsList>
          <TabsTrigger value="tax">Tax</TabsTrigger>
        </TabsList>
        <TabsContent value="tax">Figures</TabsContent>
      </Tabs>,
    );
    await userEvent.tab();
    await userEvent.tab();
    const panel = screen.getByRole('tabpanel', { name: 'Tax' });
    expect(panel).toHaveFocus();
    expect(panel).toHaveClass('focus-visible:outline-[3px]', 'focus-visible:outline-ring');
  });
});
