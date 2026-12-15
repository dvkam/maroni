import { type QueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { type MaroniApi, installMaroniUi, useDynamicModalContext } from "@maroni/components";
import { Drawer, DrawerContent, DrawerOverlay } from "@maroni/components/ui";
import { mockFA2TokenRaw, mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  networksActions,
  setTokenBalancesData,
} from "@maroni/state";
import { EtherlinkMichelsonNetworks, MAINNET } from "@maroni/tezos";

import { useCommandModalPort } from "./CommandBus";
import { TestCommandBus, fixedVault } from "../mocks/TestCommandBus";
import { type VaultState } from "../vault/vault";
import { act, dynamicModalContextMock, render, screen, waitFor, within } from "../mocks/testUtils";
import { SETTINGS_SECURITY_SECTION_ID, SettingsView } from "../views/settings/SettingsView";
// The app loads each command's module, and the dialogs some of them open, on first use. Loaded
// with this file, no test waits for a module's first import, which takes long on a slow machine.
import "./batch";
import "./exportActivity";
import "./lock";
import "./navigation";
import "./receive";
import "./search";
import "./security";
import "./send";
import "./status";
import "../components/AssetSearch/AssetSearchDialog";
import "../components/ExportActivity/ExportActivityModal";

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

// The Settings screen, where the router of the tests shows nothing.
const Settings = () =>
  useRouterState({ select: state => state.location.pathname }) === "/settings" ? (
    <SettingsView />
  ) : null;

const renderBus = (store: MaroniStore, queryClient?: QueryClient) =>
  render(
    <TestCommandBus>
      <ModalPort />
      <Path />
      <Settings />
    </TestCommandBus>,
    { store, ...(queryClient === undefined ? {} : { queryClient }) }
  );

/** A query cache in which the account holds one token, youves uUSD. */
const tokenCache = (): QueryClient => {
  const queryClient = makeQueryClient();
  const usd = mockFA2TokenRaw(0, account.address.pkh, { symbol: "uUSD", name: "youves uUSD" });
  setTokenBalancesData(queryClient, MAINNET, [usd]);
  mergeTokensData(queryClient, MAINNET, [usd.token]);
  return queryClient;
};

// The commands that open the screens added after the first set, with input each accepts.
const OPENERS = [
  ["search.open", { query: "uusd" }],
  ["batch.open", undefined],
  ["activity.openExport", undefined],
  ["security.open", undefined],
] as const;

/** Each command is refused with `message`, and neither a dialog nor another screen shows. */
const expectRefused = async (message: string) => {
  const before = path();
  for (const [id, input] of OPENERS) {
    expect(await dispatch(id, input)).toEqual({ ok: false, code: "EXECUTION_FAILED", message });
  }
  expect(path()).toBe(before);
  expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
};

const scrollIntoView = vi.fn<(options?: ScrollIntoViewOptions) => void>();

beforeEach(() => {
  // The test router keeps its path in the location hash, which outlives a test.
  window.location.hash = "";
  // The test DOM lays nothing out and has no scrolling of its own.
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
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
        id: "wallet.lock",
        description: "Locks the wallet; the page reloads to the lock screen after answering.",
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
      {
        id: "search.open",
        description:
          "Opens the search of every account's tokens and NFTs, with an optional query typed in; chooses nothing.",
        sensitivity: "public",
      },
      {
        id: "batch.open",
        description: "Shows the Batch screen of the selected network; changes nothing in it.",
        sensitivity: "public",
      },
      {
        id: "activity.openExport",
        description:
          "Opens the dialog to export the activity of the accounts the Operations screen shows; exports nothing.",
        sensitivity: "public",
      },
      {
        id: "security.open",
        description: "Shows the Security section of the Settings screen; changes no setting.",
        sensitivity: "public",
      },
    ]);

    view.unmount();

    expect(getApi().commands()).toEqual([]);
  });

  it("refuses an unknown command and invalid input, and does nothing", async () => {
    renderBus(walletStore());
    const before = path();

    expect(await dispatch("onboarding.openImport")).toMatchObject({
      ok: false,
      code: "UNKNOWN_COMMAND",
    });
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

  it("reports the lock screen while the vault keeps the wallet closed, and refuses to open screens", async () => {
    // The lock screen shows: the store holds nothing of the stored wallet.
    render(
      <TestCommandBus vault={fixedVault({ status: "locked", notice: null })}>
        <Path />
      </TestCommandBus>,
      { store: makeStore() }
    );

    expect(await dispatch("app.status")).toEqual({
      ok: true,
      data: { screen: "lock", isLocked: true, network: "mainnet", accountCount: 0 },
    });
    expect(getApi().state()).toMatchObject({ vaultLocked: true, isOnboarded: true });
    expect(await dispatch("nav.tokens")).toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "The wallet is locked.",
    });
  });

  it("tells its watchers when the vault opens, with nothing else changing", async () => {
    let state: VaultState = { status: "locked", notice: null };
    const listeners = new Set<() => void>();
    const vault = {
      getState: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      lock: () => Promise.resolve(),
    };
    // The store already holds the wallet: only the vault's state changes below.
    render(<TestCommandBus vault={vault} />, { store: walletStore() });
    expect(getApi().state().vaultLocked).toBe(true);
    const watcher = vi.fn();
    const stop = getApi().subscribe(watcher);

    act(() => {
      state = { status: "open" };
      listeners.forEach(listener => listener());
    });
    stop();

    expect(watcher).toHaveBeenCalledTimes(1);
    expect(watcher).toHaveBeenCalledWith(expect.objectContaining({ vaultLocked: false }));
    expect(await dispatch("app.status")).toMatchObject({ data: { isLocked: false } });
  });

  it("answers wallet.lock first, then locks as Lock Maroni does", async () => {
    const vault = { ...fixedVault(), lock: vi.fn(() => Promise.resolve()) };
    render(<TestCommandBus vault={vault} />, { store: walletStore() });

    let answer: unknown;
    let locksWhenAnswered = -1;
    await act(async () => {
      answer = await getApi().dispatch("wallet.lock");
      // Read as the answer arrives: the lock follows on a later task, which on a slow machine
      // can run before `act` returns.
      locksWhenAnswered = vault.lock.mock.calls.length;
    });

    expect(answer).toEqual({ ok: true, data: { locked: true } });
    expect(locksWhenAnswered).toBe(0);
    await waitFor(() => expect(vault.lock).toHaveBeenCalledWith("manual"));
    expect(vault.lock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "while the lock screen shows",
      fixedVault({ status: "locked", notice: null }),
      makeStore,
      "The wallet is locked.",
    ],
    [
      "before a wallet is set up",
      fixedVault({ status: "empty", passwordChosen: false }),
      makeStore,
      "No wallet is set up yet.",
    ],
    // The store holds a new wallet's first account; the vault is still saving it.
    [
      "while a new wallet's first account is being saved",
      fixedVault({ status: "empty", passwordChosen: true }),
      walletStore,
      "The wallet is not open yet.",
    ],
  ])("refuses wallet.lock %s, and locks nothing", async (_when, fixed, store, message) => {
    const vault = { ...fixed, lock: vi.fn(() => Promise.resolve()) };
    render(<TestCommandBus vault={vault} />, { store: store() });

    expect(await dispatch("wallet.lock")).toEqual({ ok: false, code: "EXECUTION_FAILED", message });
    await act(async () => new Promise(resolve => setTimeout(resolve, 0)));
    expect(vault.lock).not.toHaveBeenCalled();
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

describe("<CommandBus /> opening the search, the batch, the export and Security", () => {
  it("opens the asset search with the query typed in, and chooses no result", async () => {
    renderBus(walletStore(), tokenCache());

    expect(await dispatch("search.open", { query: "uusd" })).toEqual({
      ok: true,
      data: { modal: "asset-search" },
    });

    const field = await screen.findByRole("combobox", { name: "Search tokens and NFTs" });
    expect(field).toHaveValue("uusd");
    expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual([
      expect.stringMatching(/^uUSDyouves uUSD/),
    ]);
    expect(getApi().state().activeModal).toBe("asset-search");
    // The search is all that opened: no send form for the token, which a choice would open.
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1);
    expect(field).toBeVisible();
  });

  it("shows the Batch screen", async () => {
    renderBus(walletStore());

    expect(await dispatch("batch.open")).toEqual({ ok: true, data: { screen: "batch" } });
    await waitFor(() => expect(path()).toBe("/batch"));
    expect(await dispatch("app.status")).toMatchObject({ ok: true, data: { screen: "batch" } });
  });

  it("opens the export dialog for the accounts the Operations screen shows", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    renderBus(walletStore());

    expect(await dispatch("activity.openExport")).toEqual({
      ok: true,
      data: { modal: "export-activity" },
    });

    expect(await screen.findByRole("heading", { name: "Export activity" })).toBeVisible();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: new RegExp(account.label) })).toBeChecked();
    expect(screen.queryByTestId("export-progress")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(getApi().state().activeModal).toBe("export-activity");
  });

  it("shows the Security section of the Settings screen", async () => {
    renderBus(walletStore());

    expect(await dispatch("security.open")).toEqual({
      ok: true,
      data: { screen: "settings", section: "security" },
    });

    expect(path()).toBe("/settings");
    const section = document.getElementById(SETTINGS_SECURITY_SECTION_ID);
    expect(section).toContainElement(screen.getByRole("heading", { name: "Security" }));
    expect(scrollIntoView.mock.contexts).toEqual([section]);
    expect(getApi().state().activeModal).toBeNull();
  });

  it("opens nothing over another dialog, and changes no screen behind it", async () => {
    renderBus(walletStore());
    expect(await dispatch("receive.open")).toEqual({ ok: true, data: { modal: "receive" } });
    dynamicModalContextMock.openWith.mockClear();

    await expectRefused("Another dialog is open.");
    expect(getApi().state().activeModal).toBe("receive");
  });

  it("opens nothing over a drawer of a screen, and changes no screen behind it", async () => {
    render(
      <TestCommandBus>
        <ModalPort />
        <Path />
        <Drawer isOpen onClose={() => {}} placement="right">
          <DrawerOverlay />
          <DrawerContent>An account</DrawerContent>
        </Drawer>
      </TestCommandBus>,
      { store: walletStore() }
    );
    expect(await screen.findByText("An account")).toBeVisible();

    await expectRefused("Another dialog is open.");
  });

  it("refuses before a wallet is set up, and on a network that shows balances only", async () => {
    const view = renderBus(makeStore());
    await expectRefused("No wallet is set up yet.");
    view.unmount();

    const store = walletStore();
    store.dispatch(networksActions.setCurrent(EtherlinkMichelsonNetworks[0]!));
    renderBus(store);
    await expectRefused("This is not available on etherlink-michelson-mainnet.");
  });

  it("refuses input the commands do not take, and opens nothing", async () => {
    renderBus(walletStore());
    const before = path();

    for (const [id, input] of [
      ["search.open", { query: 42 }],
      ["search.open", { query: "u".repeat(101) }],
      ["search.open", { query: "uusd", choose: 0 }],
      ["batch.open", { add: { amount: "1" } }],
      ["activity.openExport", { format: "csv" }],
      ["security.open", "/settings"],
    ] as const) {
      expect(await dispatch(id, input)).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    }
    expect(path()).toBe(before);
    expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
