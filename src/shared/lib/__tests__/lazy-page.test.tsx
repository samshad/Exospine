import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { lazyNamed, lazyRoute, preloadLazyPages } from '../lazy-page';

const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>;
const Page = () => <p>The page</p>;

describe('lazy-page', () => {
  it('lazyNamed renders the named export once its module loads', async () => {
    const Lazy = lazyNamed(() => Promise.resolve({ Hello }), 'Hello');
    render(
      <Suspense fallback={null}>
        <Lazy name="Sam" />
      </Suspense>,
    );
    expect(await screen.findByText('Hello Sam')).toBeVisible();
  });

  it('lazyRoute keeps the path and renders the page', async () => {
    const route = lazyRoute(
      '/page',
      lazyNamed(() => Promise.resolve({ Page }), 'Page'),
    );
    expect(route.path).toBe('/page');
    render(<>{route.element}</>);
    expect(await screen.findByText('The page')).toBeVisible();
  });

  it('preloadLazyPages loads every module lazyNamed was given', async () => {
    const first = vi.fn(() => Promise.resolve({ Page }));
    const second = vi.fn(() => Promise.resolve({ Hello }));
    lazyNamed(first, 'Page');
    lazyNamed(second, 'Hello');
    await preloadLazyPages();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });
});
