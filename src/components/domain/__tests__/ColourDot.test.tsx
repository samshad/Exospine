import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ColourDot } from '../ColourDot';

describe('ColourDot', () => {
  it('fills the dot with the colour', () => {
    const { container } = render(<ColourDot colour="#ff0000" />);
    expect((container.firstElementChild as HTMLElement).style.backgroundColor).toBe(
      'rgb(255, 0, 0)',
    );
  });

  it('is an empty ring without a colour', () => {
    const { container } = render(<ColourDot colour={null} />);
    expect((container.firstElementChild as HTMLElement).style.backgroundColor).toBe('');
  });
});
