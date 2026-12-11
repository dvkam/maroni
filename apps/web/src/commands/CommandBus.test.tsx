import { useRouterState } from "@tanstack/react-router";
import { type MaroniApi, installMaroniUi } from "@maroni/components";
import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, accountsActions, addTestAccount, makeStore } from "@maroni/state";

import { CommandBus } from "./CommandBus";
import { useCommandWalletDialogs } from "./useCommandWalletDialogs";
import { act, render, screen, waitFor } from "../testUtils";
import { lockWallet } from "../utils/lockWallet";
// The app loads each command's module on its first dispatch. Loaded with this file, no test waits
// for a module's first import, which takes long on a slow machine.
import "./lock";
import "./navigation";
import "./onboarding";
import "./receive";
import "./send";
import "./status";

vi.mock("../utils/lockWallet", () => ({ lockWallet: vi.fn() }));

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

const account = mockMnemonicAccount(0);
const RECIPIENT = mockImplicitAccount(1).address.pkh;

/** A wallet with one account, unlocked unless `unlocked` is false. */
const walletStore = ({ unlocked = true } = {}): MaroniStore => {
  const store = makeStore();
  addTestAccount(store, account);
  if (unlocked) {
    store.dispatch(accountsActions.setCurrent(account.address.pkh));
  }
  return store;
};

/** Hands the wallet's dialogs to the commands, as the unlocked wallet does. */
const WalletDialogs = () => {
  useCommandWalletDialogs();
  return null;
};

const renderBus = (store: MaroniStore) =>
  render(
    <CommandBus>
      <WalletDialogs />
      <Path />
    </CommandBus>,
    { store }
  );

const COMMANDS = [
  ["nav.tokens", "Shows the Tokens screen of the unlocked wallet."],
  ["nav.nfts", "Shows the NFTs screen of the unlocked wallet."],
  ["nav.earn", "Shows the Earn screen of the unlocked wallet."],
  ["nav.activity", "Shows the Activity screen of the unlocked wallet."],
  [
    "app.status",
    "Tells which screen is shown, whether the wallet is locked, the network and the number of accounts.",
  ],
  ["receive.open", "Opens the Receive dialog of the current account."],
  [
    "send.open",
    "Opens the form to send tez from the current account, filled with an optional recipient and amount; sends nothing.",
  ],
  ["onboarding.openImport", "Opens the Import wallet dialog on the welcome screen."],
  ["wallet.lock", "Locks the wallet; the page reloads to the lock screen after answering."],
];

describe("<CommandBus />", () => {
  it("lists exactly the app's commands while mounted, and none after", async () => {
    const view = renderBus(walletStore());

    expect(getApi().commands()).toEqual(
      COMMANDS.map(([id, description]) => ({ id, description, sensitivity: "public" }))
    );

    view.unmount();

    expect(getApi().commands()).toEqual([]);
    expect(await dispatch("nav.tokens")).toMatchObject({ ok: false, code: "UNKNOWN_COMMAND" });
  });

  it("refuses an unknown command and invalid input, and does nothing", async () => {
    renderBus(walletStore());
    expect(path()).toBe("/tokens");

    expect(await dispatch("nav.settings")).toEqual({
      ok: false,
      code: "UNKNOWN_COMMAND",
      message: 'There is no command "nav.settings".',
    });
    expect(await dispatch("nav.activity", { to: "/activity" })).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });
    expect(await dispatch("send.open", { recipient: "tz1NotAnAddress", amount: "1" })).toEqual({
      ok: false,
      code: "INVALID_INPUT",
      message: "recipient: Not a Tezos address.",
    });
    expect(await dispatch("send.open", { amount: "-1" })).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });

    expect(path()).toBe("/tokens");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getApi().state().activeModal).toBeNull();
  });

  it("shows the screen a navigation command names", async () => {
    renderBus(walletStore());

    expect(await dispatch("nav.activity")).toEqual({ ok: true, data: { screen: "activity" } });
    expect(path()).toBe("/activity");
    expect(await dispatch("nav.nfts", {})).toEqual({ ok: true, data: { screen: "nfts" } });
    expect(path()).toBe("/nfts");
    expect(await dispatch("app.status")).toEqual({
      ok: true,
      data: { screen: "nfts", isLocked: false, network: "mainnet", accountCount: 1 },
    });
  });

  it("refuses to navigate a locked wallet", async () => {
    renderBus(walletStore({ unlocked: false }));

    expect(await dispatch("nav.earn")).toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "The wallet is locked.",
    });
    expect(path()).toBe("/tokens");
    expect(await dispatch("app.status")).toEqual({
      ok: true,
      data: { screen: "welcome", isLocked: true, network: "mainnet", accountCount: 1 },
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
    // The form waits for the person; the sign page comes only after Preview.
    expect(screen.getByRole("button", { name: "Preview" })).toBeVisible();
    expect(screen.queryByText("Confirm Transaction")).not.toBeInTheDocument();
    expect(getApi().state().activeModal).toBe("send");
    // No dialog is opened over another.
    expect(await dispatch("receive.open")).toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "Another dialog is open.",
    });
  });

  it("opens the import dialog only on the welcome screen", async () => {
    const unlocked = renderBus(walletStore());
    expect(await dispatch("onboarding.openImport")).toMatchObject({
      ok: false,
      message: "The welcome screen is not shown.",
    });
    unlocked.unmount();

    renderBus(makeStore());
    expect(await dispatch("onboarding.openImport")).toEqual({
      ok: true,
      data: { modal: "import-wallet" },
    });
    expect(await screen.findByRole("heading", { name: "Import wallet" })).toBeVisible();
  });

  it("answers wallet.lock first, then locks", async () => {
    renderBus(walletStore());

    expect(await dispatch("wallet.lock")).toEqual({ ok: true, data: { locked: true } });
    await waitFor(() => expect(lockWallet).toHaveBeenCalledTimes(1));
  });

  it("reports only the seven fields of the snapshot, and when they change", async () => {
    renderBus(walletStore());
    const snapshots: unknown[] = [];
    const stop = getApi().subscribe(snapshot => snapshots.push(snapshot));

    expect(getApi().state()).toEqual({
      network: "mainnet",
      isReadOnlyNetwork: false,
      isOnboarded: false,
      accountCount: 1,
      batchCount: 0,
      vaultLocked: false,
      activeModal: null,
    });

    expect(await dispatch("receive.open")).toEqual({ ok: true, data: { modal: "receive" } });
    await waitFor(() => expect(snapshots).toHaveLength(1));
    expect(snapshots[0]).toMatchObject({ activeModal: "receive" });
    stop();
  });
});
