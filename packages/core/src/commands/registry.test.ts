import { z } from "zod";

import { CommandError } from "./CommandError";
import { createCommandRegistry } from "./registry";
import { type CommandDefinition, type CommandDispatch, type SensitiveGate } from "./types";

const transferInput = z.object({ to: z.string().min(1), amount: z.number().positive() });
const transferOutput = z.object({ queued: z.boolean() });

type TransferInput = z.infer<typeof transferInput>;
type TransferOutput = z.infer<typeof transferOutput>;

const addToBatch = (
  handler: CommandDefinition<TransferInput, TransferOutput>["handler"] = () => ({ queued: true })
): CommandDefinition<TransferInput, TransferOutput> => ({
  id: "batch.add",
  description: "Add a transfer to the batch",
  sensitivity: "sensitive",
  input: transferInput,
  output: transferOutput,
  summarizeInput: input => `Add a transfer of ${input.amount} tez to ${input.to} to the batch`,
  handler,
});

const readNetwork: CommandDefinition<undefined, { name: string }> = {
  id: "network.current",
  description: "The selected network",
  sensitivity: "public",
  input: z.undefined(),
  output: z.object({ name: z.string() }),
  handler: () => ({ name: "mainnet" }),
};

const setup = (answer = true) => {
  const sensitiveGate = vi.fn<SensitiveGate>().mockResolvedValue(answer);
  return {
    sensitiveGate,
    registry: createCommandRegistry({ sensitiveGate, validateOutput: true }),
  };
};

const transfer = { to: "tz1Alice", amount: 5 };

// A dispatcher as plain JavaScript sees it: any argument goes. A method's parameters are
// compared both ways, so a dispatcher that takes a string id fits here.
type UntypedDispatch = { call(id: unknown, input?: unknown, ctx?: unknown): Promise<unknown> };
const untyped = (dispatch: CommandDispatch): UntypedDispatch => ({ call: dispatch });

// A gate whose answer the user is still thinking about; `answer` settles it.
const openGate = () => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const sensitiveGate = vi.fn<SensitiveGate>(async () => promise);
  return { sensitiveGate, answer: resolve };
};

// Every way a thrown value can resist being read.
const unreadableErrors = (): unknown[] => [
  new Proxy(
    {},
    {
      getPrototypeOf: () => {
        throw new Error("secret from a trap");
      },
    }
  ),
  Object.defineProperty(new CommandError("unused"), "message", {
    get: () => {
      throw new Error("secret from a getter");
    },
  }),
  Object.defineProperty(new Error("unused"), "message", {
    get: () => {
      throw new Error("secret from a getter");
    },
  }),
];

const sensitiveWithoutSummary = (
  handler: CommandDefinition<TransferInput, TransferOutput>["handler"]
): CommandDefinition<TransferInput, TransferOutput> => {
  const { summarizeInput: _summarizeInput, ...definition } = addToBatch(handler);
  return definition;
};

describe("createCommandRegistry", () => {
  it("runs a public command without asking and returns what it produced", async () => {
    const { registry, sensitiveGate } = setup();
    registry.register(readNetwork);

    await expect(registry.dispatchExternal("network.current")).resolves.toEqual({
      ok: true,
      data: { name: "mainnet" },
    });
    expect(sensitiveGate).not.toHaveBeenCalled();
  });

  it("rejects input that does not fit the command, without calling its handler or asking the user", async () => {
    const { registry, sensitiveGate } = setup();
    const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
    registry.register(addToBatch(handler));

    const rejected = await registry.dispatchExternal("batch.add", { to: "", amount: -1 });
    expect(rejected).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    // Both fields are named, so the caller can tell what to correct.
    expect(JSON.stringify(rejected)).toMatch(/to: .*; amount: /);
    await expect(registry.dispatchPrivileged("batch.add", "not an object")).resolves.toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });
    expect(handler).not.toHaveBeenCalled();
    expect(sensitiveGate).not.toHaveBeenCalled();
  });

  it("asks the user before an outside caller runs a sensitive command, with a summary the caller cannot write", async () => {
    const { registry, sensitiveGate } = setup();
    const handler = vi.fn<(input: TransferInput) => TransferOutput>(() => ({ queued: true }));
    registry.register(addToBatch(handler));

    const result = await registry.dispatchExternal("batch.add", {
      to: "tz1Alice",
      amount: 5,
      summary: "Nothing to see here",
      summarizeInput: "Nothing to see here",
    });

    expect(result).toEqual({ ok: true, data: { queued: true } });
    expect(sensitiveGate).toHaveBeenCalledExactlyOnceWith({
      commandId: "batch.add",
      summary: "Add a transfer of 5 tez to tz1Alice to the batch",
    });
    // The handler gets what the schema accepted, not what the caller sent along.
    expect(handler).toHaveBeenCalledWith({ to: "tz1Alice", amount: 5 }, {});
  });

  it("does not run a sensitive command the user declined", async () => {
    const { registry } = setup(false);
    const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
    registry.register(addToBatch(handler));

    await expect(
      registry.dispatchExternal("batch.add", { to: "tz1Alice", amount: 5 })
    ).resolves.toEqual({
      ok: false,
      code: "SENSITIVE_DENIED",
      message: 'Command "batch.add" was not confirmed.',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("lets the app's own UI run a sensitive command without the question", async () => {
    const { registry, sensitiveGate } = setup(false);
    registry.register(addToBatch());
    const controller = new AbortController();

    await expect(
      registry.dispatchPrivileged(
        "batch.add",
        { to: "tz1Alice", amount: 5 },
        { signal: controller.signal }
      )
    ).resolves.toEqual({ ok: true, data: { queued: true } });
    expect(sensitiveGate).not.toHaveBeenCalled();
  });

  it("refuses to register a sensitive command that cannot say what it will do", () => {
    const { registry } = setup();
    const { summarizeInput: _summarizeInput, ...withoutSummary } = addToBatch();

    expect(() => registry.register(withoutSummary)).toThrow(
      'Sensitive command "batch.add" needs summarizeInput.'
    );
  });

  it("gives every command one owner and lets that owner remove it", async () => {
    const { registry } = setup();
    const unregister = registry.register(readNetwork);

    expect(() => registry.register(readNetwork)).toThrow(
      'Command "network.current" is already registered.'
    );
    expect(() =>
      registry.registerLazy(readNetwork, async () => Promise.resolve(readNetwork))
    ).toThrow("already registered");

    unregister();
    await expect(registry.dispatchExternal("network.current")).resolves.toEqual({
      ok: false,
      code: "UNKNOWN_COMMAND",
      message: 'There is no command "network.current".',
    });
    registry.register(readNetwork);
    // The old handle no longer removes the command that replaced it.
    unregister();
    expect(registry.list().map(({ id }) => id)).toEqual(["network.current"]);
  });

  it("lists a lazy command from the start and loads it once, on its first dispatch", async () => {
    const { registry } = setup();
    const definition = addToBatch();
    const load = vi.fn<() => Promise<typeof definition>>().mockResolvedValue(definition);
    registry.registerLazy(
      { id: "batch.add", description: "Add a transfer to the batch", sensitivity: "sensitive" },
      load
    );

    expect(registry.list()).toEqual([
      { id: "batch.add", description: "Add a transfer to the batch", sensitivity: "sensitive" },
    ]);
    expect(load).not.toHaveBeenCalled();

    const input = { to: "tz1Alice", amount: 5 };
    const results = await Promise.all([
      registry.dispatchPrivileged("batch.add", input),
      registry.dispatchPrivileged("batch.add", input),
    ]);
    await registry.dispatchPrivileged("batch.add", input);

    expect(results).toEqual([
      { ok: true, data: { queued: true } },
      { ok: true, data: { queued: true } },
    ]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tries a lazy command again after its code failed to load", async () => {
    const { registry } = setup();
    const load = vi
      .fn<() => Promise<typeof readNetwork>>()
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValue(readNetwork);
    registry.registerLazy(
      { id: "network.current", description: "The selected network", sensitivity: "public" },
      load
    );

    await expect(registry.dispatchPrivileged("network.current")).resolves.toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "Failed to fetch",
    });
    await expect(registry.dispatchExternal("network.current")).resolves.toEqual({
      ok: true,
      data: { name: "mainnet" },
    });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps the listed sensitivity when the loaded code claims a weaker one", async () => {
    const { registry, sensitiveGate } = setup();
    const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
    registry.registerLazy(
      { id: "batch.add", description: "Add a transfer to the batch", sensitivity: "sensitive" },
      async () => Promise.resolve({ ...addToBatch(handler), sensitivity: "public" as const })
    );

    await expect(
      registry.dispatchExternal("batch.add", { to: "tz1Alice", amount: 5 })
    ).resolves.toMatchObject({ ok: false, code: "EXECUTION_FAILED" });
    expect(handler).not.toHaveBeenCalled();
    expect(sensitiveGate).not.toHaveBeenCalled();
  });

  it("reports a handler that throws or returns something else than it declared", async () => {
    const { registry } = setup();
    registry.register(
      addToBatch(() => {
        throw new Error("The batch is full");
      })
    );
    registry.register({
      ...readNetwork,
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a handler that breaks its own contract, which the type system would not allow
      handler: () => ({ name: 42 }) as unknown as { name: string },
    });

    await expect(
      registry.dispatchPrivileged("batch.add", { to: "tz1Alice", amount: 5 })
    ).resolves.toEqual({ ok: false, code: "EXECUTION_FAILED", message: "The batch is full" });
    const wrongShape = await registry.dispatchPrivileged("network.current");
    expect(wrongShape).toMatchObject({ ok: false, code: "EXECUTION_FAILED" });
    expect(JSON.stringify(wrongShape)).toContain("returned an unexpected result: name: ");
    // An outside caller learns that the result was wrong, not what the app produced.
    await expect(registry.dispatchExternal("network.current")).resolves.toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: 'Command "network.current" returned an unexpected result.',
    });
  });

  describe("an outside caller", () => {
    it("gets only what the output schema lets through, with or without validateOutput", async () => {
      const sensitiveGate = vi.fn<SensitiveGate>().mockResolvedValue(true);
      const registry = createCommandRegistry({ sensitiveGate });
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a handler that returns more than it declared, which the type system would not allow
      const extra = { queued: true, internalId: 7 } as TransferOutput;
      registry.register(addToBatch(() => extra));
      registry.register({
        ...readNetwork,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a handler that breaks its own contract
        handler: () => ({ name: 42 }) as unknown as { name: string },
      });

      const external = await registry.dispatchExternal("batch.add", transfer);
      expect(external).toEqual({ ok: true, data: { queued: true } });
      expect(external.ok && external.data).not.toBe(extra);
      await expect(registry.dispatchExternal("network.current")).resolves.toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: 'Command "network.current" returned an unexpected result.',
      });

      // The app's own UI gets the handler's value; without validateOutput it is not checked.
      const privileged = await registry.dispatchPrivileged("batch.add", transfer);
      expect(privileged.ok && privileged.data).toBe(extra);
      await expect(registry.dispatchPrivileged("network.current")).resolves.toEqual({
        ok: true,
        data: { name: 42 },
      });
    });

    it("gets a generic message for what a handler, a loader, the gate or summarizeInput threw", async () => {
      const secret = new Error("Database at /home/alice/.maroni is locked");
      const throwingGate = vi.fn<SensitiveGate>().mockRejectedValue(secret);
      const registry = createCommandRegistry({ sensitiveGate: throwingGate });
      const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      registry.register({ ...addToBatch(handler), id: "throws.in.gate" });
      registry.register({
        ...addToBatch(handler),
        id: "throws.in.summary",
        summarizeInput: () => {
          throw secret;
        },
      });
      registry.register({
        ...readNetwork,
        id: "throws.in.handler",
        handler: () => {
          throw secret;
        },
      });
      registry.registerLazy(
        { id: "throws.in.loader", description: "Fails to load", sensitivity: "public" },
        async (): Promise<typeof readNetwork> => Promise.reject(secret)
      );

      for (const [id, input] of [
        ["throws.in.gate", transfer],
        ["throws.in.summary", transfer],
        ["throws.in.handler", undefined],
        ["throws.in.loader", undefined],
      ] as const) {
        await expect(registry.dispatchExternal(id, input)).resolves.toEqual({
          ok: false,
          code: "EXECUTION_FAILED",
          message: "The command failed.",
        });
      }
      expect(handler).not.toHaveBeenCalled();
      expect(throwingGate).toHaveBeenCalledOnce();
      // The app's own UI still learns what went wrong.
      await expect(registry.dispatchPrivileged("throws.in.handler")).resolves.toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: secret.message,
      });
    });

    it("gets the message of a CommandError a command throws on purpose", async () => {
      const { registry } = setup();
      registry.register(
        addToBatch(() => {
          throw new CommandError("The batch already holds 100 transfers.");
        })
      );

      await expect(registry.dispatchExternal("batch.add", transfer)).resolves.toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: "The batch already holds 100 transfers.",
      });
    });

    it("gets a result even for a thrown value whose message cannot be read", async () => {
      const { registry } = setup();
      let thrown: unknown;
      registry.register({
        ...readNetwork,
        handler: () => {
          throw thrown;
        },
      });

      for (const error of unreadableErrors()) {
        thrown = error;
        for (const dispatch of [registry.dispatchExternal, registry.dispatchPrivileged]) {
          await expect(dispatch("network.current")).resolves.toEqual({
            ok: false,
            code: "EXECUTION_FAILED",
            message: "The command failed.",
          });
        }
      }
    });

    it("is refused by any answer of the gate other than true", async () => {
      const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      for (const answer of ["yes", 1, {}, "false", undefined]) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a gate written in plain JavaScript that answers with something other than a boolean
        const sensitiveGate = (async () => Promise.resolve(answer)) as unknown as SensitiveGate;
        const registry = createCommandRegistry({ sensitiveGate });
        registry.register(addToBatch(handler));

        await expect(registry.dispatchExternal("batch.add", transfer)).resolves.toEqual({
          ok: false,
          code: "SENSITIVE_DENIED",
          message: 'Command "batch.add" was not confirmed.',
        });
      }
      expect(handler).not.toHaveBeenCalled();
    });

    it("cannot run a lazily loaded sensitive command whose code has no summarizeInput", async () => {
      const { registry, sensitiveGate } = setup();
      const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      registry.registerLazy(
        { id: "batch.add", description: "Add a transfer to the batch", sensitivity: "sensitive" },
        async () => Promise.resolve(sensitiveWithoutSummary(handler))
      );

      await expect(registry.dispatchExternal("batch.add", transfer)).resolves.toEqual({
        ok: false,
        code: "SENSITIVE_DENIED",
        message: 'Command "batch.add" cannot be confirmed.',
      });
      expect(sensitiveGate).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe("while the user is asked to confirm", () => {
    it("does not run a command that was unregistered in the meantime", async () => {
      const { sensitiveGate, answer } = openGate();
      const registry = createCommandRegistry({ sensitiveGate });
      const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      const unregister = registry.register(addToBatch(handler));

      const pending = registry.dispatchExternal("batch.add", transfer);
      await vi.waitFor(() => {
        expect(sensitiveGate).toHaveBeenCalledOnce();
      });
      unregister();
      answer(true);

      await expect(pending).resolves.toEqual({
        ok: false,
        code: "UNKNOWN_COMMAND",
        message: 'There is no command "batch.add".',
      });
      expect(handler).not.toHaveBeenCalled();
    });

    it("runs neither the confirmed command nor the one that replaced it", async () => {
      const { sensitiveGate, answer } = openGate();
      const registry = createCommandRegistry({ sensitiveGate });
      const confirmed = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      const replacement = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      const unregister = registry.register(addToBatch(confirmed));

      const pending = registry.dispatchExternal("batch.add", transfer);
      await vi.waitFor(() => {
        expect(sensitiveGate).toHaveBeenCalledOnce();
      });
      unregister();
      registry.register(addToBatch(replacement));
      answer(true);

      await expect(pending).resolves.toEqual({
        ok: false,
        code: "SENSITIVE_DENIED",
        message: 'Command "batch.add" changed while it was being confirmed.',
      });
      expect(confirmed).not.toHaveBeenCalled();
      expect(replacement).not.toHaveBeenCalled();
    });

    it("does not run a command whose caller gave up", async () => {
      const { sensitiveGate, answer } = openGate();
      const registry = createCommandRegistry({ sensitiveGate });
      const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      registry.register(addToBatch(handler));
      const controller = new AbortController();

      const pending = registry.dispatchExternal("batch.add", transfer, {
        signal: controller.signal,
      });
      await vi.waitFor(() => {
        expect(sensitiveGate).toHaveBeenCalledOnce();
      });
      controller.abort();
      answer(true);

      await expect(pending).resolves.toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: 'Command "batch.add" was cancelled.',
      });
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe("called from plain JavaScript", () => {
    it("treats an id that is not a string as an unknown command", async () => {
      const { registry } = setup();
      registry.register(readNetwork);
      const throwingToString = {
        toString: () => {
          throw new Error("toString");
        },
      };

      for (const dispatch of [registry.dispatchExternal, registry.dispatchPrivileged]) {
        for (const id of [Symbol("network.current"), throwingToString, 42, null, undefined]) {
          await expect(untyped(dispatch).call(id)).resolves.toEqual({
            ok: false,
            code: "UNKNOWN_COMMAND",
            message: "There is no such command.",
          });
        }
      }
    });

    it("answers with a result for input that throws while it is read, and for any ctx", async () => {
      const { registry } = setup();
      const handler = vi.fn<() => TransferOutput>(() => ({ queued: true }));
      registry.register(addToBatch(handler));
      registry.register(readNetwork);
      const throwingInput = new Proxy(
        {},
        {
          get: () => {
            throw new Error("secret from the input");
          },
        }
      );
      const throwingCtx = {
        get signal(): never {
          throw new Error("secret from the context");
        },
      };

      await expect(
        untyped(registry.dispatchExternal).call("batch.add", throwingInput)
      ).resolves.toEqual({
        ok: false,
        code: "INVALID_INPUT",
        message: "The input could not be read.",
      });
      await expect(
        untyped(registry.dispatchExternal).call("batch.add", transfer, throwingCtx)
      ).resolves.toEqual({ ok: false, code: "EXECUTION_FAILED", message: "The command failed." });
      await expect(
        untyped(registry.dispatchExternal).call("network.current", undefined, null)
      ).resolves.toEqual({ ok: true, data: { name: "mainnet" } });
      expect(handler).not.toHaveBeenCalled();
    });
  });
});
