import {
  type CommandContext,
  type CommandDefinition,
  type CommandMeta,
  type CommandRegistry,
  type CommandResult,
  type SensitiveGate,
  type StandardSchemaIssue,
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

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message !== "" ? error.message : "The command failed.";

/**
 * Creates a registry of named commands.
 *
 * Every command has one owner (registering an id twice throws), validates its input before
 * its handler runs, and reports the outcome as a value: a dispatch never throws.
 */
export const createCommandRegistry = (options: {
  sensitiveGate: SensitiveGate;
  /** Also validate what handlers return. Meant for development and tests. */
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
    id: string,
    rawInput: unknown,
    ctx: CommandContext,
    external: boolean
  ): Promise<CommandResult<TOutput>> => {
    const entry = entries.get(id);
    if (entry === undefined) {
      return failure("UNKNOWN_COMMAND", `There is no command "${id}".`);
    }
    try {
      const definition = await entry.resolve();
      const input = await validate(definition.input, rawInput);
      if (input.issues !== undefined) {
        return failure("INVALID_INPUT", describeIssues(input.issues));
      }

      // The listed sensitivity decides, so a lazily loaded definition cannot loosen it.
      if (external && entry.meta.sensitivity === "sensitive") {
        if (definition.summarizeInput === undefined) {
          return failure("SENSITIVE_DENIED", `Command "${id}" cannot be confirmed.`);
        }
        const summary = definition.summarizeInput(input.value);
        if (!(await sensitiveGate({ commandId: id, summary }))) {
          return failure("SENSITIVE_DENIED", `Command "${id}" was not confirmed.`);
        }
      }

      const data = await definition.handler(input.value, ctx);
      if (validateOutput) {
        const output = await validate(definition.output, data);
        if (output.issues !== undefined) {
          return failure(
            "EXECUTION_FAILED",
            `Command "${id}" returned an unexpected result: ${describeIssues(output.issues)}`
          );
        }
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the caller names the result type; the command's output schema is what describes it
      return { ok: true, data: data as TOutput };
    } catch (error) {
      return failure("EXECUTION_FAILED", errorMessage(error));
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
