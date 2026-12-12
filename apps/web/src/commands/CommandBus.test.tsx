import { type QueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { type MaroniApi, installMaroniUi } from "@maroni/components";
import {
  type ImplicitAccount,
  mockFA2TokenRaw,
  mockImplicitAccount,
  mockMnemonicAccount,
} from "@maroni/core";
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

import { CommandBus } from "./CommandBus";
import { useCommandWalletDialogs } from "./useCommandWalletDialogs";
import {
  act,
  dynamicDrawerContextMock,
  dynamicModalContextMock,
  render,
  screen,
  waitFor,
  within,
} from "../testUtils";
import { lockWallet } from "../utils/lockWallet";
// The app loads each command's module, and the screens some of them open, on first use. Loaded
// with this file, no test waits for a module's first import, which takes long on a slow machine.
import "./batch";
import "./exportActivity";
import "./lock";
import "./navigation";
import "./onboarding";
import "./receive";
import "./search";
import "./security";
import "./send";
import "./status";
import "../components/AssetSearch/AssetSearchDialog";
import "../components/BatchCart/BatchCart";
import "../components/ExportActivity/ExportActivityModal";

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
const walletStore = ({
  unlocked = true,
  holder = account,
}: { unlocked?: boolean; holder?: ImplicitAccount } = {}): MaroniStore => {
  const store = makeStore();
  addTestAccount(store, holder);
  if (unlocked) {
    store.dispatch(accountsActions.setCurrent(holder.address.pkh));
  }
  return store;
};

/** A query cache in which the account holds one token, youves uUSD. */
const tokenCache = (): QueryClient => {
  const queryClient = makeQueryClient();
  const usd = mockFA2TokenRaw(0, account.address.pkh, { symbol: "uUSD", name: "youves uUSD" });
  setTokenBalancesData(queryClient, MAINNET, [usd]);
  mergeTokensData(queryClient, MAINNET, [usd.token]);
  return queryClient;
};

/** Hands the wallet's dialogs to the commands, as the unlocked wallet does. */
const WalletDialogs = () => {
  useCommandWalletDialogs();
  return null;
};

const renderBus = (store: MaroniStore, queryClient?: QueryClient) =>
  render(
    <CommandBus>
      <WalletDialogs />
      <Path />
    </CommandBus>,
    { store, queryClient }
  );

// The commands that open the screens added after the first set, with input each accepts.
const OPENERS = [
  ["search.open", { query: "uusd" }],
  ["batch.open", undefined],
  ["activity.openExport", undefined],
  ["security.open", undefined],
] as const;

/** Nothing is open, and nothing was asked to open. */
const expectNothingOpened = () => {
  expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
  expect(dynamicDrawerContextMock.openWith).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(getApi().state().activeModal).toBeNull();
};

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
  [
    "search.open",
    "Opens the search of the current account's tokens and NFTs, with an optional query typed in; chooses nothing.",
  ],
  ["batch.open", "Opens the batch cart of the selected network; changes nothing in it."],
  [
    "activity.openExport",
    "Opens the dialog to export the current account's activity; exports nothing.",
  ],
  ["security.open", "Opens the Security page of the menu; changes no setting."],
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

describe("<CommandBus /> opening the search, the batch cart, the export and Security", () => {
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
    expect(screen.queryByTestId("token-symbol")).not.toBeInTheDocument();
    expect(field).toBeVisible();
  });

  it("opens the asset search with an empty field when given no query", async () => {
    renderBus(walletStore());

    expect(await dispatch("search.open")).toEqual({ ok: true, data: { modal: "asset-search" } });
    expect(await screen.findByRole("combobox", { name: "Search tokens and NFTs" })).toHaveValue("");
  });

  it("opens the batch cart in the drawer, and opens nothing over it", async () => {
    renderBus(walletStore());

    expect(await dispatch("batch.open")).toEqual({ ok: true, data: { modal: "batch-cart" } });

    expect(await screen.findByRole("heading", { name: /^Batch$/ })).toBeVisible();
    expect(getApi().state().activeModal).toBe("batch-cart");
    // A drawer counts as much as a dialog.
    for (const [id, input] of [...OPENERS, ["receive.open", undefined]] as const) {
      expect(await dispatch(id, input)).toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: "Another dialog is open.",
      });
    }
    expect(dynamicDrawerContextMock.openWith).toHaveBeenCalledTimes(1);
    expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    expect(getApi().state().activeModal).toBe("batch-cart");
  });

  it("opens the export dialog for the current account, and exports nothing", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    renderBus(walletStore());

    expect(await dispatch("activity.openExport")).toEqual({
      ok: true,
      data: { modal: "export-activity" },
    });

    expect(await screen.findByRole("heading", { name: "Export activity" })).toBeVisible();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: new RegExp(account.label) })).toBeChecked();
    expect(within(dialog).getByRole("button", { name: "Export" })).toBeVisible();
    expect(screen.queryByTestId("export-progress")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(getApi().state().activeModal).toBe("export-activity");
  });

  it("opens the Security page of the menu", async () => {
    renderBus(walletStore());

    expect(await dispatch("security.open")).toEqual({ ok: true, data: { modal: "security" } });

    expect(await screen.findByTestId("security-panel")).toBeVisible();
    expect(getApi().state().activeModal).toBe("security");
    expect(lockWallet).not.toHaveBeenCalled();
  });

  it("opens nothing over another dialog", async () => {
    renderBus(walletStore());
    expect(await dispatch("receive.open")).toEqual({ ok: true, data: { modal: "receive" } });

    for (const [id, input] of OPENERS) {
      expect(await dispatch(id, input)).toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: "Another dialog is open.",
      });
    }
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1);
    expect(dynamicDrawerContextMock.openWith).not.toHaveBeenCalled();
    expect(getApi().state().activeModal).toBe("receive");
  });

  it("refuses while the wallet is locked, and opens nothing", async () => {
    renderBus(walletStore({ unlocked: false }));

    for (const [id, input] of OPENERS) {
      expect(await dispatch(id, input)).toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: "The wallet is locked.",
      });
    }
    expectNothingOpened();
  });

  it("refuses on a network where the wallet shows balances only, and opens nothing", async () => {
    const store = walletStore();
    store.dispatch(networksActions.setCurrent(EtherlinkMichelsonNetworks[0]!));
    renderBus(store);

    for (const [id, input] of OPENERS) {
      expect(await dispatch(id, input)).toEqual({
        ok: false,
        code: "EXECUTION_FAILED",
        message: "This is not available on etherlink-michelson-mainnet.",
      });
    }
    expectNothingOpened();
  });

  it("refuses the export for an account the Activity screen offers none for", async () => {
    renderBus(walletStore({ holder: mockMnemonicAccount(0, { isVerified: false }) }));

    expect(await dispatch("activity.openExport")).toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "The account's seed phrase has not been verified yet.",
    });
    expectNothingOpened();
  });

  it("refuses input the commands do not take, and opens nothing", async () => {
    renderBus(walletStore());

    for (const [id, input] of [
      ["search.open", { query: 42 }],
      ["search.open", { query: "u".repeat(101) }],
      ["search.open", { query: "uusd", choose: 0 }],
      ["search.open", "uusd"],
      ["batch.open", { add: { amount: "1" } }],
      ["activity.openExport", { format: "csv" }],
      ["security.open", { passkeyUnlock: true }],
    ] as const) {
      expect(await dispatch(id, input)).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    }
    expectNothingOpened();
  });
});
