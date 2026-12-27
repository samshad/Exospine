import userEvent from '@testing-library/user-event';

async function press(target: Element) {
  // A dialog listens for outside presses from the next tick.
  await new Promise((resolve) => setTimeout(resolve));
  await userEvent.click(target);
}

/** Presses the dimmed page behind an open dialog or sheet. */
export async function pressOverlay(slot: 'dialog-overlay' | 'sheet-overlay') {
  const overlay = document.querySelector(`[data-slot="${slot}"]`);
  if (overlay === null) throw new Error(`no ${slot}`);
  await press(overlay);
}

/** Presses a button inside a stand-in for the toaster, which takes presses over any dialog. */
export async function pressToast() {
  const toaster = document.body.appendChild(document.createElement('div'));
  toaster.setAttribute('data-sonner-toaster', '');
  toaster.style.pointerEvents = 'auto';
  try {
    await press(toaster.appendChild(document.createElement('button')));
  } finally {
    toaster.remove();
  }
}
