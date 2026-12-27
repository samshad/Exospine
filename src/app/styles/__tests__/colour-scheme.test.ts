/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const html = readFileSync(join(__dirname, '..', '..', '..', '..', 'index.html'), 'utf8');
const css = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8');

/** The `color-scheme` values set in the one top-level block of a selector. */
function schemesOf(selector: string): string[] {
  const blocks = css.split(`\n${selector} {\n`).slice(1);
  expect(blocks).toHaveLength(1);
  const body = blocks[0]?.split('\n}')[0] ?? '';
  return [...body.matchAll(/^\s*color-scheme:\s*([^;]+);/gm)].map((match) => match[1] ?? '');
}

describe("the browser's own controls", () => {
  it('are light until the styles load', () => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    const metas = [...page.querySelectorAll('meta[name="color-scheme"]')];
    expect(metas.map((meta) => meta.getAttribute('content'))).toEqual(['light']);
  });

  it("follow the app's look, not the theme of the computer", () => {
    expect(schemesOf(':root')).toEqual(['light']);
    expect(schemesOf('.dark')).toEqual(['dark']);
  });
});
