import { createRequire } from "node:module";

import { type CommandResult } from "@maroni/core";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { z } from "zod";

import { bindAppCommands, lazyAppCommand } from "./appCommands";
import { createPersonConfirmationGate } from "./personConfirmationGate";
import { DynamicDisclosureProvider, useDynamicModalContext } from "../components/DynamicDisclosure";
import { act, render, screen, userEvent, waitFor } from "../testUtils";
import { type MaroniApi, type MaroniStateSnapshot, installMaroniUi } from "../utils/maroniUi";

const isMaroniApi = (value: unknown): value is MaroniApi =>
  typeof value === "object" && value !== null && "dispatch" in value && "invoke" in value;

const getApi = (): MaroniApi => {
  installMaroniUi(window);
  const api: unknown = Reflect.get(window, "maroniApi");
  if (!isMaroniApi(api)) {
    throw new Error("window.maroniApi is not installed.");
  }
  return api;
};

const hasFunction = <TName extends string>(
  value: unknown,
  name: TName
): value is Record<TName, (...args: unknown[]) => unknown> =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, name) === "function";

/**
 * A click the browser itself dispatches, as it does for a person's pointer or key press. jsdom,
 * like a browser, marks every event a script creates as untrusted; its own helper for the events
 * it fires stands in for the person here.
 */
const clickAsPerson = (element: Element) => {
  const load = createRequire(import.meta.url);
  const events: unknown = load("jsdom/lib/jsdom/living/helpers/events.js");
  const utils: unknown = load("jsdom/lib/jsdom/living/generated/utils.js");
  if (!hasFunction(events, "fireAnEvent") || !hasFunction(utils, "implForWrapper")) {
    throw new Error("jsdom no longer has the helpers this test fires a trusted click with.");
  }
  act(() => {
    events.fireAnEvent("click", utils.implForWrapper(element), undefined, {
      bubbles: true,
      cancelable: true,
    });
  });
};

const SNAPSHOT: MaroniStateSnapshot = {
  network: "mainnet",
  isReadOnlyNetwork: false,
  isOnboarded: true,
  accountCount: 1,
  batchCount: 0,
  vaultLocked: false,
  activeModal: null,
};

const watchNothing = () => () => undefined;

const revealCommand = (handler: (input: { label: string }) => { shown: boolean }) =>
  lazyAppCommand(
    { id: "test.reveal", description: "Shows something private.", sensitivity: "sensitive" },
    async (_host: undefined, meta) =>
      Promise.resolve({
        ...meta,
        input: z.object({ label: z.string() }).strict(),
        output: z.object({ shown: z.boolean() }),
        summarizeInput: ({ label }: { label: string }) => `Show ${label}.`,
        handler,
      })
  );

const publicCommand = lazyAppCommand(
  { id: "test.other", description: "Does something harmless.", sensitivity: "public" },
  async (_host: undefined, meta) =>
    Promise.resolve({
      ...meta,
      input: z.unknown(),
      output: z.object({ done: z.boolean() }),
      handler: () => ({ done: true }),
    })
);

/** The command bus of an app whose sensitive command is confirmed in its modal. */
const Bus = ({
  handler,
  hasModal = true,
}: {
  handler: (input: { label: string }) => { shown: boolean };
  hasModal?: boolean;
}) => {
  const { openWith } = useDynamicModalContext();
  const latest = useRef(openWith);
  useLayoutEffect(() => {
    latest.current = openWith;
  }, [openWith]);
  useEffect(
    () =>
      bindAppCommands(window, {
        commands: [revealCommand(handler), publicCommand],
        host: undefined,
        sensitiveGate: createPersonConfirmationGate(() => (hasModal ? latest.current : undefined)),
        getSnapshot: () => SNAPSHOT,
        watch: watchNothing,
      }),
    [handler, hasModal]
  );
  return null;
};

const renderBus = (bus: ReactNode) =>
  render(<DynamicDisclosureProvider>{bus}</DynamicDisclosureProvider>);

const idOf = (label: string) => {
  const ids = getApi()
    .list()
    .filter(control => control.label === label)
    .map(control => control.id);
  expect(ids).toHaveLength(1);
  return ids[0]!;
};

/** Dispatches as a script on the page does, and records when the result arrives. */
const dispatchReveal = () => {
  const outcome: { result?: CommandResult<unknown> } = {};
  const pending = getApi()
    .dispatch("test.reveal", { label: "the recovery phrase" })
    .then(result => {
      outcome.result = result;
      return result;
    });
  return { outcome, pending };
};

const question = async () => screen.findByRole("heading", { name: "Allow this request?" });

describe("createPersonConfirmationGate", () => {
  it("cannot be confirmed through window.maroniApi, only by the person's own click", async () => {
    const handler = vi.fn(() => ({ shown: true }));
    renderBus(<Bus handler={handler} />);
    const { outcome, pending } = dispatchReveal();

    expect(await question()).toBeVisible();
    // The summary comes from the command and its validated input, never from the caller.
    expect(screen.getByText("Show the recovery phrase.")).toBeVisible();
    const confirm = screen.getByRole("button", { name: "Confirm" });
    // The control is in the catalog like every other, so a test of the catalog still sees it.
    const confirmId = idOf("Confirm");

    // Everything the interface can do to the button.
    const api = getApi();
    act(() => {
      expect(api.invoke(confirmId)).toBe(true);
      expect(api.press(confirmId)).toBe(true);
      expect(api.pressKey(confirmId, "Enter")).toBe(true);
      expect(api.pressKey(confirmId, " ")).toBe(true);
      api.pressGlobalKey("Enter");
    });
    // Another command does not answer it either.
    await act(async () => {
      expect(await api.dispatch("test.other")).toEqual({ ok: true, data: { done: true } });
    });
    // Nor does a script's click from outside the interface: user-event dispatches events too.
    await userEvent.click(confirm);
    await act(async () => {
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    });

    expect(outcome.result).toBeUndefined();
    expect(handler).not.toHaveBeenCalled();
    expect(confirm).toBeVisible();

    clickAsPerson(confirm);

    expect(await pending).toEqual({ ok: true, data: { shown: true } });
    expect(handler).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("lets an automation answer no, which runs nothing", async () => {
    const handler = vi.fn(() => ({ shown: true }));
    renderBus(<Bus handler={handler} />);
    const { pending } = dispatchReveal();
    await question();

    act(() => {
      getApi().invoke(idOf("Cancel"));
    });

    expect(await pending).toEqual({
      ok: false,
      code: "SENSITIVE_DENIED",
      message: 'Command "test.reveal" was not confirmed.',
    });
    expect(handler).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens with the focus on Cancel, so a key press already under way answers no", async () => {
    const handler = vi.fn(() => ({ shown: true }));
    renderBus(<Bus handler={handler} />);
    const { pending } = dispatchReveal();
    await question();

    const cancel = screen.getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toHaveFocus());

    await userEvent.keyboard("{Enter}");

    expect(await pending).toMatchObject({ ok: false, code: "SENSITIVE_DENIED" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers no when the question leaves the screen unanswered", async () => {
    const handler = vi.fn(() => ({ shown: true }));
    const view = renderBus(<Bus handler={handler} />);
    const { pending } = dispatchReveal();
    await question();

    // The bus stays; the modal provider and with it the question go.
    view.rerender(<Bus handler={handler} />);

    expect(await pending).toMatchObject({ ok: false, code: "SENSITIVE_DENIED" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers no without asking when the app has no modal to ask in", async () => {
    const handler = vi.fn(() => ({ shown: true }));
    renderBus(<Bus handler={handler} hasModal={false} />);

    expect(await dispatchReveal().pending).toMatchObject({ ok: false, code: "SENSITIVE_DENIED" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(handler).not.toHaveBeenCalled();
  });
});
