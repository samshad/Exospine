import { afterEach, expect, it, vi } from 'vitest';

import { captureOpener, focusBack, keepOpener } from '../focus-opener';

function draw(html: string) {
  document.body.innerHTML = html;
}
function get(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`no ${id}`);
  return element;
}
const row = (id: string) =>
  `<li id="${id}"><button id="${id}-edit">Edit</button><button id="${id}-delete">Delete</button></li>`;
const LIST = `<main><button id="add">Add</button><ul>${row('a')}${row('b')}${row('c')}</ul></main>`;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

it.each([
  ['the next row', ['b'], 'c-delete'],
  ['the row before when it was the last', ['b', 'c'], 'a-delete'],
])('goes to the same button of %s', (_, gone, expected) => {
  draw(LIST);
  const opener = captureOpener(get('b-delete'));
  for (const id of gone) get(id).remove();
  focusBack(opener);
  expect(document.activeElement?.id).toBe(expected);
});

it('goes to nobody when another page took the place, or the caller wants no neighbour', () => {
  draw(LIST);
  const opener = captureOpener(get('b-delete'));
  get('b').remove();
  expect(focusBack(opener, { orNeighbour: false })).toBeUndefined();
  const main = document.querySelector('main');
  if (main !== null) main.innerHTML = '<button>Other page</button>';
  expect(focusBack(opener)).toBeUndefined();
  expect(document.body).toHaveFocus();
});

it('goes to the chosen tab when the opener is a tab that is not chosen', () => {
  const tab = (id: string, chosen: boolean) =>
    `<button role="tab" id="${id}" aria-selected="${String(chosen)}">${id}</button>`;
  draw(`<div role="tablist">${tab('month', true)}${tab('custom', false)}</div>`);
  focusBack(captureOpener(get('custom')));
  expect(get('month')).toHaveFocus();
});

it.each([
  ['itself', ['a'], ['a']],
  ['one that it opened', ['b', 'a'], ['a', 'b']],
  ['the last of three', ['b', 'c', 'a'], ['a', 'b', 'c']],
])('goes back to the first opener when a closed dialog was opened again from %s', (_, to, from) => {
  const box = (id: string) =>
    `<div role="dialog" data-state="closed" id="${id}"><button id="in-${id}">In</button></div>`;
  draw(`<main><button id="open">Open</button></main>${box('a')}${box('b')}${box('c')}`);
  keepOpener(get('a'), captureOpener(get('open')));
  to.forEach((id, nth) => {
    keepOpener(get(id), captureOpener(get(`in-${from[nth] ?? ''}`)));
  });
  for (const id of from) {
    focusBack(captureOpener(get(`in-${id}`)));
    expect(get('open')).toHaveFocus();
    get('open').blur();
  }
});

it('has no opener when nothing has the focus', () => {
  draw(LIST);
  expect(captureOpener()).toBeNull();
});

it('stops waiting for a disabled opener when its page is left', async () => {
  draw('<main><button id="pay" disabled>Pay</button></main>');
  const start = location.pathname;
  const enable = async () => {
    get('pay').removeAttribute('disabled');
    // The observer reports after the change.
    await Promise.resolve();
  };
  const opener = captureOpener(get('pay'));
  focusBack(opener);
  history.replaceState(null, '', '/another-page');
  await enable();
  history.replaceState(null, '', start);
  expect(document.body).toHaveFocus();

  get('pay').setAttribute('disabled', '');
  focusBack(opener);
  await enable();
  expect(get('pay')).toHaveFocus();
});

it('on touch keeps the page still and does not open the keyboard', () => {
  draw('<main><input id="search" /><button id="open">Open</button></main>');
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  focusBack(captureOpener(get('search')));
  expect(focus).not.toHaveBeenCalled();
  focusBack(captureOpener(get('open')));
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
});
