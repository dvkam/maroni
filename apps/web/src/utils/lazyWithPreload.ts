import { type ComponentType, lazy } from "react";

/**
 * `React.lazy` with a `preload()` that loads the component ahead of its first render.
 *
 * A plain `React.lazy` component always suspends on its first render, even when its module has
 * already been imported: it only sees the import promise settle on a later tick. React then shows
 * the Suspense fallback and holds the real content back for its fallback throttle (300ms). Once
 * `preload()` has settled, this component renders on the first try instead.
 */
export const lazyWithPreload = <P extends object>(load: () => Promise<ComponentType<P>>) => {
  let loaded: ComponentType<P> | undefined;
  const preload = () =>
    load().then(component => {
      loaded = component;
      return component;
    });

  const Component = lazy(() => {
    if (loaded) {
      const result = { default: loaded };
      // React.lazy only needs a thenable. This one settles synchronously, so the first render
      // gets the component instead of suspending.
      // oxlint-disable-next-line unicorn/no-thenable -- a synchronous thenable is the point here
      const settled = { then: (resolve: (value: typeof result) => void) => resolve(result) };
      return settled as unknown as Promise<typeof result>;
    }
    return preload().then(component => ({ default: component }));
  });

  return Object.assign(Component, { preload });
};
