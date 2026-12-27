import { type ComponentType, createElement, lazy, type LazyExoticComponent, Suspense } from 'react';
import type { RouteObject } from 'react-router';

/** Every module loader `lazyNamed` was given, in the order they were made. */
const loaders = new Set<() => Promise<unknown>>();

/**
 * A component that loads its module the first time it renders: `load` imports the module and
 * `name` picks the export. Render it inside `Suspense` (blank fallback), or route it with `lazyRoute`.
 */
export function lazyNamed<K extends string, P extends object>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
): LazyExoticComponent<ComponentType<P>> {
  loaders.add(load);
  return lazy(() => load().then((module) => ({ default: module[name] })));
}

/** A route whose page loads the first time it opens, with a blank fallback meanwhile. */
export function lazyRoute(path: string, Page: ComponentType): RouteObject {
  return { path, element: createElement(Suspense, { fallback: null }, createElement(Page)) };
}

/** Loads every module a `lazyNamed` component was made from, so the first open never waits. */
export async function preloadLazyPages(): Promise<void> {
  await Promise.all([...loaders].map((load) => load()));
}
