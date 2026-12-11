import { CommandError } from "./CommandError";
import {
  type CommandContext,
  type CommandDefinition,
  type CommandMeta,
  type CommandRegistry,
  type CommandResult,
  type SensitiveGate,
  type StandardSchemaIssue,
  type StandardSchemaResult,
  type StandardSchemaV1,
} from "./types";

// What the registry keeps per command. The definition's own input and output types are not
// known here; everything that crosses this boundary is checked against the command's schemas.
type AnyDefinition = CommandDefinition<unknown, unknown>;

type Entry = {
  readonly meta: CommandMeta;
  /** Resolves the definition, loading it first if the command was registered lazily. */
  readonly resolve: () => Promise<AnyDefinition>;
};

const failure = <TOutput>(
  code: Exclude<CommandResult<TOutput>, { ok: true }>["code"],
  message: string
): CommandResult<TOutput> => ({ ok: false, code, message });

const describeIssues = (issues: readonly StandardSchemaIssue[]): string =>
  issues
    .map(issue => {
      const path = (issue.path ?? [])
        .map(segment => String(typeof segment === "object" ? segment.key : segment))
        .join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");

const validate = async (schema: StandardSchemaV1, value: unknown) =>
  schema["~standard"].validate(value);

const GENERIC_FAILURE = "The command failed.";

/**
 * The text a caller gets for something a command, its loader, the gate or `summarizeInput`
 * threw. An outside caller gets only what a command chose to tell it with a `CommandError`;
 * any other message can describe the app's internals. Whatever was thrown can be a Proxy or
 * have a throwing `message` getter, so reading it falls back to the generic text.
 */
const thrownMessage = (error: unknown, external: boolean): string => {
  try {
    if (error instanceof CommandError || (!external && error instanceof Error)) {
      const message: unknown = error.message;
      return typeof message === "string" && message !== "" ? message : GENERIC_FAILURE;
    }
    return GENERIC_FAILURE;
  } catch {
    return GENERIC_FAILURE;
  }
};

/**
 * Creates a registry of named commands.
 *
 * Every command has one owner (registering an id twice throws), validates its input before
 * its handler runs, and reports the outcome as a value: a dispatch never throws.
 */
export const createCommandRegistry = (options: {
  sensitiveGate: SensitiveGate;
  /**
   * Also validate what handlers return to `dispatchPrivileged`. Meant for development and tests;
   * `dispatchExternal` always validates.
   */
  validateOutput?: boolean;
}): CommandRegistry => {
  const { sensitiveGate, validateOutput = false } = options;
  const entries = new Map<string, Entry>();

  const add = (meta: CommandMeta, resolve: Entry["resolve"]) => {
    if (entries.has(meta.id)) {
      throw new Error(`Command "${meta.id}" is already registered.`);
    }
    const entry: Entry = {
      meta: { id: meta.id, description: meta.description, sensitivity: meta.sensitivity },
      resolve,
    };
    entries.set(meta.id, entry);
    return () => {
      // Only this registration is removed, not a later one under the same id.
      if (entries.get(meta.id) === entry) {
        entries.delete(meta.id);
      }
    };
  };

  const dispatch = async <TOutput>(
    id: unknown,
    rawInput: unknown,
    ctx: CommandContext | null | undefined,
    external: boolean
  ): Promise<CommandResult<TOutput>> => {
    // Plain JavaScript can pass anything as the id. Only a string names a command, and nothing
    // else is put into a message, where converting it could throw.
    if (typeof id !== "string") {
      return failure("UNKNOWN_COMMAND", "There is no such command.");
    }
    const entry = entries.get(id);
    if (entry === undefined) {
      return failure("UNKNOWN_COMMAND", `There is no command "${id}".`);
    }
    const context = ctx ?? {};
    try {
      const definition = await entry.resolve();
      let input: StandardSchemaResult<unknown>;
      try {
        input = await validate(definition.input, rawInput);
      } catch (error) {
        // Input that throws while the schema reads it (a getter, a Proxy) is the caller's to fix.
        return failure(
          "INVALID_INPUT",
          external ? "The input could not be read." : thrownMessage(error, false)
        );
      }
      if (input.issues !== undefined) {
        return failure("INVALID_INPUT", describeIssues(input.issues));
      }

      // The listed sensitivity decides, so a lazily loaded definition cannot loosen it.
      if (external && entry.meta.sensitivity === "sensitive") {
        if (definition.summarizeInput === undefined) {
          return failure("SENSITIVE_DENIED", `Command "${id}" cannot be confirmed.`);
        }
        const summary = definition.summarizeInput(input.value);
        // Only an explicit yes confirms; any other answer, from a gate written in plain
        // JavaScript for example, is a refusal.
        const answer: unknown = await sensitiveGate({ commandId: id, summary });
        if (answer !== true) {
          return failure("SENSITIVE_DENIED", `Command "${id}" was not confirmed.`);
        }
        // The user may take a while to answer. The command they confirmed is the one that runs,
        // or nothing does.
        const current = entries.get(id);
        if (current === undefined) {
          return failure("UNKNOWN_COMMAND", `There is no command "${id}".`);
        }
        if (current !== entry) {
          return failure(
            "SENSITIVE_DENIED",
            `Command "${id}" changed while it was being confirmed.`
          );
        }
        if (context.signal?.aborted === true) {
          return failure("EXECUTION_FAILED", `Command "${id}" was cancelled.`);
        }
      }

      const data = await definition.handler(input.value, context);
      // An outside caller always gets a checked result; for the app's own UI it is optional.
      if (!external && !validateOutput) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the caller names the result type; the command's output schema is what describes it
        return { ok: true, data: data as TOutput };
      }
      const output = await validate(definition.output, data);
      if (output.issues !== undefined) {
        // The issues describe what the app produced, which is not for an outside caller.
        return failure(
          "EXECUTION_FAILED",
          external
            ? `Command "${id}" returned an unexpected result.`
            : `Command "${id}" returned an unexpected result: ${describeIssues(output.issues)}`
        );
      }
      // An outside caller gets only what the output schema let through (a schema can strip
      // keys); the app's own UI gets the handler's value as it is.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the caller names the result type; the command's output schema is what describes it
      return { ok: true, data: (external ? output.value : data) as TOutput };
    } catch (error) {
      return failure("EXECUTION_FAILED", thrownMessage(error, external));
    }
  };

  return {
    register: definition => {
      if (definition.sensitivity === "sensitive" && definition.summarizeInput === undefined) {
        throw new Error(`Sensitive command "${definition.id}" needs summarizeInput.`);
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stored without its input and output types; the handler only ever receives what its own input schema accepted
      const stored = definition as unknown as AnyDefinition;
      return add(definition, async () => Promise.resolve(stored));
    },
    registerLazy: (meta, load) => {
      let loading: Promise<AnyDefinition> | undefined;
      const resolve = async (): Promise<AnyDefinition> => {
        loading ??= load().then(definition => {
          if (definition.id !== meta.id || definition.sensitivity !== meta.sensitivity) {
            throw new Error(`Command "${meta.id}" loaded a definition that does not match it.`);
          }
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see register
          return definition as unknown as AnyDefinition;
        });
        try {
          return await loading;
        } catch (error) {
          // A failed load (offline, for example) is tried again on the next dispatch.
          loading = undefined;
          throw error;
        }
      };
      return add(meta, resolve);
    },
    list: () => Array.from(entries.values(), entry => entry.meta),
    dispatchPrivileged: async (id, rawInput, ctx = {}) => dispatch(id, rawInput, ctx, false),
    dispatchExternal: async (id, rawInput, ctx = {}) => dispatch(id, rawInput, ctx, true),
  };
};
