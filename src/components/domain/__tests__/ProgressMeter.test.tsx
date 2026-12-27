import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { cssPercent, meterShape } from '../progress-meter-model';
import { ProgressMeter } from '../ProgressMeter';

const meter = (props: Partial<Parameters<typeof ProgressMeter>[0]> = {}) =>
  render(<ProgressMeter name="Food" ratio={40} band="normal" label="40%" {...props} />);

describe('ProgressMeter (stories 3, 13)', () => {
  it('is a progressbar with its value and name', () => {
    meter();
    const bar = screen.getByRole('progressbar', { name: 'Food' });
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('writes widths as clean percents, without float noise (R88)', () => {
    const shape = meterShape(29, 'normal', 14, 57);
    expect(cssPercent(shape.fill)).toBe('29%');
    expect(cssPercent(shape.ghostWidth)).toBe('14%');
    expect(cssPercent(shape.marker ?? 0)).toBe('57%');
    expect(cssPercent(100 / 31 / 100)).toBe('3.23%');
  });

  it('normal: no badge, no icon', () => {
    meter();
    expect(screen.queryByTestId('meter-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('meter-warning-icon')).not.toBeInTheDocument();
  });

  it('warning: icon, stripes and the percent badge, not by colour alone', () => {
    meter({ ratio: 80, band: 'warning', label: '80%' });
    expect(screen.getByTestId('meter-warning-icon')).toBeInTheDocument();
    expect(screen.getByTestId('meter-badge')).toHaveTextContent('80%');
    expect(screen.getByTestId('meter-fill').className).toContain('repeating-linear-gradient');
  });

  it('over: red fill and the badge, bar held at full width, real number shown', () => {
    meter({ ratio: 125, band: 'over', label: '125%' });
    expect(screen.getByTestId('meter-badge')).toHaveTextContent('125%');
    expect(screen.getByTestId('meter-fill').className).toContain('bg-destructive');
    expect(screen.getByTestId('meter-fill')).toHaveStyle({ width: '100%' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '125%');
  });

  it('over without warning (Income): normal fill, neutral badge with the label, no red', () => {
    render(<ProgressMeter ratio={112} band="over" warning={false} label="112%" name="Pay" />);
    expect(screen.getByTestId('meter-badge')).toHaveTextContent('112%');
    expect(screen.getByTestId('meter-badge').className).not.toContain('bg-destructive');
    expect(screen.getByTestId('meter-fill').className).not.toContain('bg-destructive');
    expect(screen.getByTestId('meter-fill')).toHaveStyle({ width: '100%' });
  });

  it('shows the label as given, so precision is the caller choice (99.9% stays 99.9%)', () => {
    meter({ ratio: 99, band: 'warning', label: '99.9%' });
    expect(screen.getByTestId('meter-badge')).toHaveTextContent('99.9%');
  });

  it('draws a Scheduled ghost segment after the fill, never past the track', () => {
    meter({ ratio: 40, scheduledRatio: 80 });
    expect(screen.getByTestId('meter-ghost')).toHaveStyle({ left: '40%', width: '60%' });
  });

  it('draws no ghost without Scheduled and a today marker only when asked', () => {
    meter();
    expect(screen.queryByTestId('meter-ghost')).not.toBeInTheDocument();
    expect(screen.queryByTestId('meter-marker')).not.toBeInTheDocument();
  });

  it('draws the today marker at its place', () => {
    meter({ markerRatio: 30 });
    expect(screen.getByTestId('meter-marker')).toHaveStyle({ left: '30%' });
  });

  it('with no share: empty bar, no value, no badge', () => {
    meter({ ratio: null, band: null, label: null });
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
    expect(screen.queryByTestId('meter-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('meter-fill')).toHaveStyle({ width: '0%' });
  });
});

describe('meterShape', () => {
  it('clamps drawing to 0 to 1 and never lets the ghost pass the track', () => {
    expect(meterShape(-5, 'normal', null, 150).fill).toBe(0);
    expect(meterShape(-5, 'normal', null, 150).marker).toBe(1);
    expect(meterShape(100, 'over', 30, null).ghostWidth).toBe(0);
  });
});
