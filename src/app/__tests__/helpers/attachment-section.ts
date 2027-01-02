/**
 * The section "Attachments" of an open editor, as a person finds and presses it. Open the editor
 * with `attachment-screen.ts`, which also gives these on.
 */
import { act, screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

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
export const queryRow = (name: string) => inSection().queryByText(name)?.closest('li') ?? null;

const button = (name: string | RegExp) => inSection().queryByRole('button', { name });

/** A link, or a shut button when Drive may not be read. */
export const openOf = (name: string) =>
  inSection().queryByRole('link', { name: `Open ${name}` }) ?? button(`Open ${name}`);
export const previewOf = (name: string) => button(`Preview ${name}`);
export const removeOf = (name: string) => button(`Remove ${name}`);
export const tryAgainOf = (name: string) =>
  within(row(name)).queryByRole('button', { name: 'Try again' });
export const progressOf = (name: string) => inSection().queryByRole('progressbar', { name });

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
 * "Add attachment" (when it still stands), then "File" or "Photo", then the files. The user must be
 * set up with `applyAccept: false`, as `openAttachments` does, so that a wrong kind arrives too.
 * A photo is one file, and the app gives it its own name.
 */
export async function pick(user: User, how: 'File' | 'Photo', ...specs: PickedSpec[]) {
  const add = addButton();
  if (add) await user.click(add);
  const press = how === 'File' ? fileButton() : photoButton();
  if (!press) throw new Error(`no button "${how}" (test)`);
  await user.click(press);
  const fields = [...section().querySelectorAll<HTMLInputElement>('input[type="file"]')];
  const field = fields.find((each) => each.hasAttribute('capture') === (how === 'Photo'));
  if (!field) throw new Error(`no file field for "${how}" (test)`);
  const files = specs.map(fileOf);
  await user.upload(field, field.multiple ? files : files.slice(0, 1));
}

/* Saving and leaving. */

export const save = (user: User) =>
  user.click(within(editorDialog()).getByRole('button', { name: 'Save' }));

export const cancel = (user: User) =>
  user.click(within(editorDialog()).getByRole('button', { name: 'Cancel' }));

export const pressEscape = (user: User) => user.keyboard('{Escape}');

/** The browser's Back. */
export const goBack = (router: { navigate: (to: number) => Promise<void> }) =>
  act(() => router.navigate(-1));

export const discardQuestion = () => screen.queryByRole('dialog', { name: 'Discard changes?' });

export async function answerDiscard(user: User, answer: 'Discard' | 'Keep Editing') {
  const question = await screen.findByRole('dialog', { name: 'Discard changes?' }, SLOW);
  await user.click(within(question).getByRole('button', { name: answer }));
}
