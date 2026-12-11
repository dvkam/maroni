export type StandardSchemaIssue = {
  readonly message: string;
  /** Where in the value the problem is: property keys, or objects that carry one. */
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
};

/**
 * The part of the Standard Schema v1 interface the registry uses. Zod schemas implement it,
 * so a command can describe its input and output with Zod without this package importing it.
 */
export type StandardSchemaV1<TInput = unknown, TOutput = TInput> = {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown
    ) => StandardSchemaResult<TOutput> | Promise<StandardSchemaResult<TOutput>>;
    /** Type information only; never read at runtime. */
    readonly types?: { readonly input: TInput; readonly output: TOutput } | undefined;
  };
};

export type StandardSchemaResult<TOutput> =
  | { readonly value: TOutput; readonly issues?: undefined }
  | { readonly issues: readonly StandardSchemaIssue[] };

/**
 * `sensitive` commands change state or hand out data. Called from outside the app's own UI,
 * they run only after the user has confirmed them.
 */
export type CommandSensitivity = "public" | "sensitive";

export type CommandMeta = {
  readonly id: string;
  readonly description: string;
  readonly sensitivity: CommandSensitivity;
};

export type CommandContext = {
  readonly signal?: AbortSignal | undefined;
};

export type CommandDefinition<TInput, TOutput> = CommandMeta & {
  readonly input: StandardSchemaV1<unknown, TInput>;
  readonly output: StandardSchemaV1<unknown, TOutput>;
  /**
   * What the user is asked to confirm, built from the validated input. Required for a
   * sensitive command; the caller cannot supply or influence this text in any other way.
   */
  readonly summarizeInput?: ((input: TInput) => string) | undefined;
  readonly handler: (input: TInput, ctx: CommandContext) => Promise<TOutput> | TOutput;
};

/** Asks the user whether a sensitive command may run. Resolves to their answer. */
export type SensitiveGate = (request: {
  readonly commandId: string;
  readonly summary: string;
}) => Promise<boolean>;

export type CommandFailureCode =
  | "UNKNOWN_COMMAND"
  | "INVALID_INPUT"
  | "SENSITIVE_DENIED"
  | "EXECUTION_FAILED";

export type CommandResult<TOutput> =
  | { readonly ok: true; readonly data: TOutput }
  | { readonly ok: false; readonly code: CommandFailureCode; readonly message: string };

export type CommandDispatch = <TOutput = unknown>(
  id: string,
  rawInput?: unknown,
  ctx?: CommandContext
) => Promise<CommandResult<TOutput>>;

export type CommandRegistry = {
  /** Registers a command. Returns a function that removes it again. */
  register: <TInput, TOutput>(definition: CommandDefinition<TInput, TOutput>) => () => void;
  /**
   * Registers a command whose code is loaded on its first dispatch. It is listed from the
   * start; `load` must resolve to a definition with the same id and sensitivity.
   */
  registerLazy: <TInput, TOutput>(
    meta: CommandMeta,
    load: () => Promise<CommandDefinition<TInput, TOutput>>
  ) => () => void;
  list: () => readonly CommandMeta[];
  /** For the app's own UI: runs a command without the confirmation step. Never put on `window`. */
  dispatchPrivileged: CommandDispatch;
  /**
   * For callers outside the app's UI: sensitive commands are confirmed by the user first. The
   * caller gets only what the command's output schema accepts, and of what a command throws,
   * only the message of a `CommandError`.
   */
  dispatchExternal: CommandDispatch;
};
