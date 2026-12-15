import { type QueryClient } from "@tanstack/react-query";
import { type MaroniApi, installMaroniUi, useDynamicModalContext } from "@maroni/components";
import { Button, ModalContent } from "@maroni/components/ui";
import { mockFA2TokenRaw, mockMnemonicAccount, mockNFTRaw } from "@maroni/core";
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
import { MAINNET, mockContractAddress } from "@maroni/tezos";
import { type ReactElement } from "react";

import { AssetSearchButton } from "./AssetSearchButton";
import { CommandBus } from "../../commands/CommandBus";
// Loaded with this file, so the dispatch below does not wait for the command's first import.
import "../../commands/send";
import { Layout } from "../../Layout";
import {
  act,
  dynamicDrawerContextMock,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
} from "../../testUtils";
import { NFTDrawer } from "../../views/NFTs/NFTDrawer";
import { App } from "../App";
import { FormPage as SendTokensFormPage } from "../SendFlow/Token/FormPage";

vi.mock("@maroni/data-polling", () => ({
  useDataPolling: vi.fn(),
  usePrefetchOperations: () => vi.fn(),
}));

// The parts of the signed-in layout that play no part in the search.
vi.mock("../Footer", () => ({ Footer: () => null }));
vi.mock("../Header", () => ({ Header: () => null }));
vi.mock("../Main", () => ({ Main: () => null }));
vi.mock("../Navbar", () => ({ Navbar: () => null }));
vi.mock("../OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("../Sidebar", () => ({ Sidebar: () => null }));

const account = mockMnemonicAccount(0);
const other = mockMnemonicAccount(1);

const usd = mockFA2TokenRaw(0, account.address.pkh, { symbol: "uUSD", name: "youves uUSD" });
const tezzard = mockNFTRaw(1, account.address.pkh, { name: "Tezzard #42", symbol: "" });
// Held by another account of the wallet, which the web app does not show beside the current one.
const otherUsd = mockFA2TokenRaw(2, other.address.pkh, { symbol: "uUSDT", name: "Tether" });

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  store.dispatch(networksActions.setCurrent(MAINNET));
  addTestAccount(store, account);
  addTestAccount(store, other);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
  // The browser security tips have been read, so the signed-in layout opens no dialog of its own.
  store.dispatch(accountsActions.setAlerts({ key: "isExtensionsWarningShown", value: true }));
  const balances = [usd, tezzard, otherUsd];
  setTokenBalancesData(queryClient, MAINNET, balances);
  mergeTokensData(
    queryClient,
    MAINNET,
    balances.map(balance => balance.token)
  );
});

afterEach(() => {
  localStorage.clear();
});

const field = () => screen.findByRole("combobox", { name: "Search tokens and NFTs" });

// The dialog appears once its code has loaded, and takes the focus a moment after.
const expectFieldFocused = async () =>
  waitFor(() =>
    expect(screen.getByRole("combobox", { name: "Search tokens and NFTs" })).toHaveFocus()
  );

const pressShortcut = () => {
  const event = new KeyboardEvent("keydown", {
    key: "k",
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    document.body.dispatchEvent(event);
  });
  return event;
};

const OtherDialog = () => {
  const { openWith } = useDynamicModalContext();
  return (
    <Button onClick={() => openWith(<ModalContent>Another dialog</ModalContent>)}>
      Open another dialog
    </Button>
  );
};

const lastOpened = (opened: typeof dynamicModalContextMock.openWith) => {
  const element: unknown = opened.mock.lastCall?.[0];
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what openWith was given
  return element as ReactElement<Record<string, unknown>>;
};

describe("the asset search of the web app", () => {
  it("opens from its button, which names the shortcut", async () => {
    const user = userEvent.setup();
    render(<AssetSearchButton />, { store, queryClient });
    const button = screen.getByRole("button", { name: "Search tokens and NFTs" });
    expect(button).toHaveAttribute("aria-keyshortcuts", "Control+K");

    await user.click(button);

    await expectFieldFocused();
    // The current account's assets, as the token and NFT lists show them.
    expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual([
      expect.stringMatching(/^uUSDyouves uUSD/),
      expect.stringMatching(/^Tezzard #42/),
    ]);
  });

  it("opens the send form for a chosen token, from the current account", async () => {
    const user = userEvent.setup();
    render(<AssetSearchButton />, { store, queryClient });
    await user.click(screen.getByRole("button", { name: "Search tokens and NFTs" }));

    await user.type(await field(), "uusd");
    await user.keyboard("{Enter}");

    expect(await screen.findByTestId("token-symbol")).toHaveTextContent("uUSD");
    const form = lastOpened(dynamicModalContextMock.openWith);
    expect(form.type).toBe(SendTokensFormPage);
    expect(form.props["sender"]).toEqual(account);
    expect(form.props["token"]).toMatchObject({
      type: "fa2",
      contract: mockContractAddress(0).pkh,
    });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("opens the drawer of a chosen NFT", async () => {
    const user = userEvent.setup();
    render(<AssetSearchButton />, { store, queryClient });
    await user.click(screen.getByRole("button", { name: "Search tokens and NFTs" }));

    await user.type(await field(), "tezzard");
    await user.keyboard("{Enter}");

    const drawer = lastOpened(dynamicDrawerContextMock.openWith);
    expect(drawer.type).toBe(NFTDrawer);
    expect(drawer.props).toMatchObject({
      nft: { contract: mockContractAddress(1).pkh, tokenId: "1" },
    });
    expect(await screen.findByRole("heading", { name: "Tezzard #42" })).toBeVisible();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is a dialog that commands open nothing over, and report as open", async () => {
    const user = userEvent.setup();
    render(
      <CommandBus>
        <AssetSearchButton />
      </CommandBus>,
      { store, queryClient }
    );
    await user.click(screen.getByRole("button", { name: "Search tokens and NFTs" }));
    await expectFieldFocused();

    installMaroniUi(window);
    const api = (window as Window & { maroniApi?: MaroniApi }).maroniApi!;
    let result: unknown;
    await act(async () => {
      result = await api.dispatch("send.open", { recipient: other.address.pkh, amount: "1" });
    });

    expect(result).toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "Another dialog is open.",
    });
    expect(api.state().activeModal).toBe("asset-search");
    expect(await field()).toBeVisible();
  });

  it("opens with Ctrl+K in the signed-in wallet", async () => {
    render(<Layout />, { store, queryClient });

    expect(pressShortcut().defaultPrevented).toBe(true);

    await expectFieldFocused();
  });

  it("leaves Ctrl+K alone while another dialog is open", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Layout />
        <OtherDialog />
      </>,
      { store, queryClient }
    );
    await user.click(screen.getByRole("button", { name: "Open another dialog" }));
    expect(screen.getByText("Another dialog")).toBeVisible();

    expect(pressShortcut().defaultPrevented).toBe(false);

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText("Another dialog")).toBeVisible();
  });

  it("leaves Ctrl+K alone on the welcome screen", () => {
    render(<App />);
    expect(screen.getByTestId("welcome-view")).toBeVisible();
    expect(pressShortcut().defaultPrevented).toBe(false);
  });

  it("leaves Ctrl+K alone on the lock screen", () => {
    // A wallet is stored in the browser, and this tab has not unlocked it.
    localStorage.setItem("maroni:nonce:v1", "wrapped nonce");
    localStorage.setItem("maroni:persist:v1:accounts", "{}");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome back!" })).toBeVisible();

    expect(pressShortcut().defaultPrevented).toBe(false);
  });
});
