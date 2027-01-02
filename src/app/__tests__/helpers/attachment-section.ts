/**
 * The section "Attachments" of an open editor, as a person finds and presses it. Open the editor
 * with `attachment-screen.ts`, which also gives these on.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

import { discard } from './sync-entry-form';
import { SLOW } from './sync-screen';

type User = ReturnType<typeof userEvent.setup>;

const HEADING = { name: 'Attachments' };

/** The nearest box around the heading that holds more than the heading. */
export function section() {
  let box: HTMLElement = screen.getByRole('heading', HEADING);
  while (box.parentElement && box.textContent === HEADING.name) box = box.parentElement;
  return box;
}

const inSection = () => within(section());

/** The editor around the section. Not findable while a question stands over it. */
export function editorDialog() {
  const dialog = screen.getByRole('heading', HEADING).closest<HTMLElement>('[role="dialog"]');
  if (!dialog) throw new Error('the section is in no dialog (test)');
  return dialog;
}

/** Opens More options when it is shut, and waits for the heading. */
export async function openMoreOptions(user: User) {
  const more = await screen.findByRole('button', { name: /More options/ }, SLOW);
  if (more.getAttribute('aria-expanded') !== 'true') await user.click(more);
  await screen.findByRole('heading', HEADING, SLOW);
}

/* Rows. */

function rowAround(found: HTMLElement) {
  const row = found.closest('li');
  if (!row) throw new Error(`${found.textContent} is not in a row (test)`);
  return row;
}
export const row = (name: string) => rowAround(inSection().getByText(name));
export const findRow = async (name: string) =>
  rowAround(await inSection().findByText(name, {}, SLOW));
/** `null` only when the name stands nowhere in the section; outside a row it throws. */
export const queryRow = (name: string) => {
  const found = inSection().queryByText(name);
  return found && rowAround(found);
};

const button = (name: string | RegExp) => inSection().queryByRole('button', { name });

/** A link, or a shut button when Drive may not be read. */
export const openOf = (name: string) =>
  inSection().queryByRole('link', { name: `Open ${name}` }) ?? button(`Open ${name}`);
export const previewOf = (name: string) => button(`Preview ${name}`);
export const removeOf = (name: string) => button(`Remove ${name}`);
export const tryAgainOf = (name: string) =>
  within(row(name)).queryByRole('button', { name: 'Try again' });
export const progressOf = (name: string) => inSection().queryByRole('progressbar', { name });

/* Pressing: `user.click` on a shut button does nothing and says nothing. */

const isShut = (element: Element) =>
  element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true';

async function press(user: User, target: HTMLElement | null, name: string) {
  if (!target) throw new Error(`no button "${name}" (test)`);
  if (isShut(target)) throw new Error(`the button "${name}" is shut (test)`);
  await user.click(target);
}

/* Picking. */

export const addButton = () => button('Add attachment');
export const photoButton = () => button(/^(Photo|Take another photo)$/);
export const fileButton = () => button('File');

export interface PickedSpec {
  readonly name: string;
  /** Default `image/png`; '' for a file that the browser gives no media type. */
  readonly type?: string;
  /** In bytes, default 8. Above 1 KB only the reported size is this large, not the memory. */
  readonly size?: number;
}

export function fileOf({ name, type = 'image/png', size = 8 }: PickedSpec) {
  const real = size <= 1024 ? size : 8;
  const file = new File(['x'.repeat(real)], name, { type });
  if (real !== size) Object.defineProperty(file, 'size', { value: size });
  return file;
}

/**
 * "Add attachment" (when it still stands), then "File" or "Photo", then the files. Waits for the
 * first of these buttons to open, and throws when the press does not reach the file field. The user
 * must be set up with `applyAccept: false`, as `openAttachments` does, so that a wrong kind arrives
 * too. A photo is one file, and the app gives it its own name.
 */
export async function pick(user: User, how: 'File' | 'Photo', ...specs: PickedSpec[]) {
  const howButton = how === 'File' ? fileButton : photoButton;
  await waitFor(() => {
    const first = addButton() ?? howButton();
    if (!first || isShut(first)) throw new Error('"Add attachment" is not open (test)');
  }, SLOW);
  const add = addButton();
  if (add) await press(user, add, 'Add attachment');

  const clicked = new Set<EventTarget | null>();
  const note = (event: Event) => clicked.add(event.target);
  document.addEventListener('click', note, true);
  try {
    await press(user, howButton(), how);
  } finally {
    document.removeEventListener('click', note, true);
  }

  const fields = [...section().querySelectorAll<HTMLInputElement>('input[type="file"]')];
  const field = fields.find((each) => each.hasAttribute('capture') === (how === 'Photo'));
  if (!field) throw new Error(`no file field for "${how}" (test)`);
  if (!clicked.has(field)) throw new Error(`"${how}" did not reach its file field (test)`);
  if (isShut(field)) throw new Error(`the file field for "${how}" is shut (test)`);
  const files = specs.map(fileOf);
  await user.upload(field, field.multiple ? files : files.slice(0, 1));
}

/* Saving and leaving. */

export const save = (user: User) =>
  press(user, within(editorDialog()).getByRole('button', { name: 'Save' }), 'Save');

export const cancel = (user: User) =>
  user.click(within(editorDialog()).getByRole('button', { name: 'Cancel' }));

export const pressEscape = (user: User) => user.keyboard('{Escape}');

/** The browser's Back. */
export const goBack = (router: { navigate: (to: number) => Promise<void> }) =>
  act(() => router.navigate(-1));

export const discardQuestion = () => screen.queryByRole('dialog', { name: 'Discard changes?' });

export const answerDiscard = (user: User, answer: 'Discard' | 'Keep Editing') =>
  discard(user, answer);
