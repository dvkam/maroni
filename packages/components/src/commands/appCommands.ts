import {
  type CommandDefinition,
  type CommandMeta,
  type CommandRegistry,
  type SensitiveGate,
  createCommandRegistry,
} from "@maroni/core";

import { type MaroniStateSnapshot, attachMaroniCommandBus } from "../utils/maroniUi";

/** A command an app offers on `window.maroniApi`. Its code is loaded on its first dispatch. */
export type AppCommand<THost> = CommandMeta & {
  /** Registers the command in `registry`; `host` is how its code reaches the app. */
  readonly register: (registry: CommandRegistry, host: THost) => () => void;
};

/**
 * Describes a command whose definition `load` builds once it is first dispatched. Only `meta`
 * is part of the app's first load; `load` usually imports the module that holds the handler,
 * and gets `meta` back so that the definition repeats it exactly.
 */
export const lazyAppCommand = <THost, TInput, TOutput>(
  meta: CommandMeta,
  load: (host: THost, meta: CommandMeta) => Promise<CommandDefinition<TInput, TOutput>>
): AppCommand<THost> => ({
  id: meta.id,
  description: meta.description,
  sensitivity: meta.sensitivity,
  register: (registry, host) => registry.registerLazy(meta, async () => load(host, meta)),
});

const SNAPSHOT_FIELDS = [
  "network",
  "isReadOnlyNetwork",
  "isOnboarded",
  "accountCount",
  "batchCount",
  "vaultLocked",
  "activeModal",
] as const satisfies readonly (keyof MaroniStateSnapshot)[];

const isSameSnapshot = (a: MaroniStateSnapshot, b: MaroniStateSnapshot) =>
  SNAPSHOT_FIELDS.every(field => a[field] === b[field]);

export type AppCommandBusOptions<THost> = {
  readonly commands: readonly AppCommand<THost>[];
  readonly host: THost;
  /** Asks the person whether a sensitive command may run. */
  readonly sensitiveGate: SensitiveGate;
  readonly getSnapshot: () => MaroniStateSnapshot;
  /** Calls `onChange` whenever something the snapshot is made of may have changed. */
  readonly watch: (onChange: () => void) => () => void;
};

/**
 * Creates the app's command registry with its commands and connects it to `window.maroniApi`,
 * together with the app's state snapshot. Returns a function that removes all of it again.
 *
 * The page gets the registry's listing and its external dispatch, which validates input and
 * output and asks the person before a sensitive command runs. The registry itself, and with it
 * the dispatch without those checks, stays inside the app.
 */
export const bindAppCommands = <THost>(
  page: Window,
  { commands, host, sensitiveGate, getSnapshot, watch }: AppCommandBusOptions<THost>
): (() => void) => {
  const registry = createCommandRegistry({ sensitiveGate });
  const unregister = commands.map(command => command.register(registry, host));
  const detach = attachMaroniCommandBus(page, {
    registry: { list: registry.list, dispatchExternal: registry.dispatchExternal },
    getSnapshot,
    // A store update that changes none of the seven fields, such as a balance being polled,
    // is not passed on.
    subscribe: listener => {
      let last = getSnapshot();
      return watch(() => {
        const next = getSnapshot();
        if (!isSameSnapshot(last, next)) {
          last = next;
          listener(next);
        }
      });
    },
  });
  return () => {
    detach();
    for (const remove of unregister) {
      remove();
    }
  };
};
