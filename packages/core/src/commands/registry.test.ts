import { z } from "zod";

import { createCommandRegistry } from "./registry";
import { type CommandDefinition, type SensitiveGate } from "./types";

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

    await expect(registry.dispatchExternal("network.current")).resolves.toEqual({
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
    const wrongShape = await registry.dispatchExternal("network.current");
    expect(wrongShape).toMatchObject({ ok: false, code: "EXECUTION_FAILED" });
    expect(JSON.stringify(wrongShape)).toContain("returned an unexpected result: name: ");
  });
});
