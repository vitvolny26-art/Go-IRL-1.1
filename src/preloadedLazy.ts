import { lazy, type ComponentType } from "react";

/**
 * Lazy components from one file that can be loaded ahead of time. Once the file is loaded
 * they render at once; plain `lazy` shows its placeholder on the first use even then.
 */
export const createPreloadedModule = <Module,>(load: () => Promise<Module>) => {
  let loaded: Module | null = null;
  let loading: Promise<Module> | null = null;

  const preload = () => {
    loading ||= load().then((module) => (loaded = module), (error: unknown) => {
      loading = null;
      throw error;
    });
    return loading;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the same constraint as React.lazy
  const component = <Component extends ComponentType<any>>(pick: (module: Module) => Component) => lazy<Component>(() => {
    if (!loaded) return preload().then((module) => ({ default: pick(module) }));
    const ready = { default: pick(loaded) };
    // React reads an already settled value without suspending.
    return { then: (resolve: (value: typeof ready) => void) => resolve(ready) } as unknown as Promise<typeof ready>;
  });

  return { preload, component };
};
