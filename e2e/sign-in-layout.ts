// The functions handed to `evaluate` run in the page, so they need its types.
/// <reference lib="dom" />
/** What a person with a narrow phone must see. */
import { expect, type Locator, type Page } from '@playwright/test';

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const extra = 'document.documentElement.scrollWidth - document.documentElement.clientWidth';
  expect(await page.evaluate(extra)).toBeLessThanOrEqual(0);
}

export async function expectTapHeight(...controls: Locator[]): Promise<void> {
  for (const control of controls) {
    await expect(control).toBeVisible();
    await expect.poll(async () => (await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
}

/** One under the other, each as wide as the room their parent gives. */
export async function expectStackedFullWidth(...controls: Locator[]): Promise<void> {
  await expect(async () => {
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    for (const control of controls) {
      const room = await control.evaluate((element) => {
        const parent = element.parentElement;
        if (parent === null) return 0;
        const style = getComputedStyle(parent);
        return parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      });
      const box = await control.boundingBox();
      if (box === null) throw new Error('Not on the screen');
      expect(Math.abs(box.width - room)).toBeLessThanOrEqual(1);
      boxes.push(box);
    }
    boxes.sort((a, b) => a.y - b.y);
    boxes.slice(1).forEach((box, i) => {
      const above = boxes[i];
      expect(box.y).toBeGreaterThanOrEqual((above?.y ?? 0) + (above?.height ?? 0));
      expect(Math.abs(box.width - (above?.width ?? 0))).toBeLessThanOrEqual(1);
    });
  }).toPass();
}

/**
 * Every letter is inside the screen (sideways; also up and down with `onScreen`, for what floats
 * over the page) and inside each box that would cut it off.
 */
export async function expectWholeText(target: Locator, onScreen = false): Promise<void> {
  await expect(target).toBeVisible();
  await expect(async () => {
    const cut = await target.evaluate((element, bothWays) => {
      const found: string[] = [];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          const says = node.textContent ?? '';
          const width = document.documentElement.clientWidth;
          if (rect.left < -0.5 || rect.right > width + 0.5) found.push(`off the side: ${says}`);
          if (bothWays && (rect.top < -0.5 || rect.bottom > window.innerHeight + 0.5)) {
            found.push(`off the screen: ${says}`);
          }
          for (let box = node.parentElement; box !== null; box = box.parentElement) {
            const style = getComputedStyle(box);
            if (box === document.body || box === document.documentElement) break;
            if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
            const edge = box.getBoundingClientRect();
            if (rect.left < edge.left - 0.5 || rect.right > edge.right + 0.5) {
              found.push(`cut at the side: ${says}`);
            }
          }
          const own = element.getBoundingClientRect();
          if (rect.left < own.left - 0.5 || rect.right > own.right + 0.5) {
            found.push(`outside its box: ${says}`);
          }
        }
      }
      return found;
    }, onScreen);
    expect(cut).toEqual([]);
  }).toPass();
}
