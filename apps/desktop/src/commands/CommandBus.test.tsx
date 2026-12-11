import { useRouterState } from "@tanstack/react-router";
import { type MaroniApi, installMaroniUi, useDynamicModalContext } from "@maroni/components";
import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, accountsActions, addTestAccount, makeStore } from "@maroni/state";

import { CommandBus, useCommandModalPort } from "./CommandBus";
import { act, render, screen, waitFor } from "../mocks/testUtils";
// The app loads each command's module on its first dispatch. Loaded with this file, no test waits
// for a module's first import, which takes long on a slow machine.
import "./navigation";
import "./receive";
import "./send";
import "./status";

const isMaroniApi = (value: unknown): value is MaroniApi =>
  typeof value === "object" && value !== null && "dispatch" in value && "commands" in value;

const getApi = (): MaroniApi => {
  installMaroniUi(window);
  const api: unknown = Reflect.get(window, "maroniApi");
  if (!isMaroniApi(api)) {
    throw new Error("window.maroniApi is not installed.");
  }
  return api;
};

/** Dispatches as a script on the page does. */
const dispatch = async (id: string, input?: unknown) => {
  let result: unknown;
  await act(async () => {
    result = await getApi().dispatch(id, input);
  });
  return result;
};

const Path = () => (
  <output data-testid="path">{useRouterState({ select: state => state.location.pathname })}</output>
);

const path = () => screen.getByTestId("path").textContent;

/** Hands the test's modal context to the commands, as the layout of an open wallet does. */
const ModalPort = () => {
  const { openWith, activeModalId } = useDynamicModalContext();
  useCommandModalPort(openWith, activeModalId);
  return null;
};

const account = mockMnemonicAccount(0);
const RECIPIENT = mockImplicitAccount(1).address.pkh;

const walletStore = (): MaroniStore => {
  const store = makeStore();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
  return store;
};

const renderBus = (store: MaroniStore) =>
  render(
    <CommandBus>
      <ModalPort />
      <Path />
    </CommandBus>,
    { store }
  );

beforeEach(() => {
  // The test router keeps its path in the location hash, which outlives a test.
  window.location.hash = "";
});

describe("<CommandBus />", () => {
  it("lists exactly the app's commands while mounted, and none after", () => {
    const view = renderBus(walletStore());

    expect(getApi().commands()).toEqual([
      { id: "nav.home", description: "Shows the Accounts screen.", sensitivity: "public" },
      { id: "nav.tokens", description: "Shows the Tokens screen.", sensitivity: "public" },
      { id: "nav.nfts", description: "Shows the NFTs screen.", sensitivity: "public" },
      { id: "nav.activity", description: "Shows the Activity screen.", sensitivity: "public" },
      {
        id: "app.status",
        description:
          "Tells which screen is shown, whether the wallet is locked, the network and the number of accounts.",
        sensitivity: "public",
      },
      {
        id: "receive.open",
        description: "Opens the Receive dialog of the current account.",
        sensitivity: "public",
      },
      {
        id: "send.open",
        description:
          "Opens the form to send tez, filled with an optional recipient and amount; the person picks the account, and nothing is sent.",
        sensitivity: "public",
      },
    ]);

    view.unmount();

    expect(getApi().commands()).toEqual([]);
  });

  it("refuses an unknown command and invalid input, and does nothing", async () => {
    renderBus(walletStore());
    const before = path();

    expect(await dispatch("wallet.lock")).toMatchObject({ ok: false, code: "UNKNOWN_COMMAND" });
    expect(await dispatch("nav.tokens", "/tokens")).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });
    expect(await dispatch("send.open", { recipient: RECIPIENT, amount: "1e3" })).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });

    expect(path()).toBe(before);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the screen a navigation command names", async () => {
    renderBus(walletStore());

    expect(await dispatch("nav.activity")).toEqual({ ok: true, data: { screen: "activity" } });
    await waitFor(() => expect(path()).toBe("/operations"));
    expect(await dispatch("app.status")).toEqual({
      ok: true,
      data: { screen: "activity", isLocked: false, network: "mainnet", accountCount: 1 },
    });
  });

  it("refuses before a wallet is set up", async () => {
    renderBus(makeStore());

    expect(await dispatch("nav.tokens")).toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "No wallet is set up yet.",
    });
    expect(await dispatch("app.status")).toEqual({
      ok: true,
      data: { screen: "welcome", isLocked: true, network: "mainnet", accountCount: 0 },
    });
  });

  it("opens the send form with the recipient and amount, and submits nothing", async () => {
    renderBus(walletStore());

    expect(await dispatch("send.open", { recipient: RECIPIENT, amount: "12.5" })).toEqual({
      ok: true,
      data: { modal: "send" },
    });

    expect(await screen.findByLabelText("Amount")).toHaveValue(12.5);
    expect(screen.getByTestId("real-address-input-recipient")).toHaveValue(RECIPIENT);
    // The person chooses the account to send from.
    expect(screen.getByLabelText("From")).toHaveValue("");
    expect(screen.queryByText("Confirm Transaction")).not.toBeInTheDocument();
    expect(getApi().state()).toEqual({
      network: "mainnet",
      isReadOnlyNetwork: false,
      isOnboarded: true,
      accountCount: 1,
      batchCount: 0,
      vaultLocked: false,
      activeModal: "send",
    });
  });
});
