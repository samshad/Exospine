import { useSecondPressGuard } from '@/shared/hooks/use-second-press-guard';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CsvButton } from '../CsvButton';

/** In an app that watches the presses, with a download that ends at once. */
function Watched({ onDownload }: { onDownload: () => void }) {
  useSecondPressGuard();
  return <CsvButton label="Download CSV" busy={false} onDownload={onDownload} />;
}

/** One key-down of Enter; a browser then presses the button, also when the key repeats. */
function enterDown(button: HTMLElement, repeat: boolean) {
  if (!fireEvent.keyDown(button, { key: 'Enter', repeat })) return;
  act(() => {
    button.click();
  });
}

describe('CsvButton', () => {
  it('makes one file while Enter is held, and the next on a new press', () => {
    const onDownload = vi.fn();
    render(<Watched onDownload={onDownload} />);
    const button = screen.getByRole('button', { name: 'Download CSV' });
    button.focus();
    enterDown(button, false);
    enterDown(button, true);
    enterDown(button, true);
    expect(onDownload).toHaveBeenCalledOnce();
    fireEvent.keyUp(button, { key: 'Enter' });
    enterDown(button, false);
    expect(onDownload).toHaveBeenCalledTimes(2);
  });

  it('makes a file on each press of Space', async () => {
    const user = userEvent.setup();
    const onDownload = vi.fn();
    render(<Watched onDownload={onDownload} />);
    screen.getByRole('button', { name: 'Download CSV' }).focus();
    await user.keyboard(' ');
    await user.keyboard(' ');
    expect(onDownload).toHaveBeenCalledTimes(2);
  });

  it('downloads on a press', async () => {
    const onDownload = vi.fn();
    render(<CsvButton label="Download CSV" busy={false} onDownload={onDownload} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(onDownload).toHaveBeenCalledOnce();
  });

  it('is really disabled while shut', () => {
    render(<CsvButton label="Download CSV" busy={false} shut onDownload={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  });

  it.each([false, true])('while busy says so and only looks off (shut: %s)', async (shut) => {
    const onDownload = vi.fn();
    render(<CsvButton label="Download CSV" busy shut={shut} onDownload={onDownload} />);
    const button = screen.getByRole('button', { name: 'Exporting CSV…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toHaveAttribute('disabled');
    await userEvent.click(button);
    expect(onDownload).not.toHaveBeenCalled();
  });

  it('can go without its icon', () => {
    render(<CsvButton label="CSV" busy={false} icon={false} onDownload={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'CSV' }).querySelector('svg')).toBeNull();
  });
});
