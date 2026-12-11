import { type QueryClient } from "@tanstack/react-query";
import { useAssetSearchShortcut } from "@maroni/components";
import { mockFA2TokenRaw, mockMnemonicAccount, mockNFTRaw } from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  networksActions,
  setTokenBalancesData,
} from "@maroni/state";
import { MAINNET, formatPkh, mockContractAddress } from "@maroni/tezos";
import { type ReactElement } from "react";

import { AssetSearchButton } from "./AssetSearchButton";
import { useOpenAssetSearch } from "./useOpenAssetSearch";
import {
  act,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
} from "../../mocks/testUtils";
import { FormPage as SendTokenFormPage } from "../SendFlow/Token/FormPage";

const first = mockMnemonicAccount(0);
const second = mockMnemonicAccount(1);

const usd = mockFA2TokenRaw(0, first.address.pkh, { symbol: "uUSD", name: "youves uUSD" });
const tether = mockFA2TokenRaw(1, second.address.pkh, { symbol: "uUSDT", name: "Tether" });
const tezzard = mockNFTRaw(2, second.address.pkh, { name: "Tezzard #42", symbol: "" });
tezzard.token.contract.alias = "Tezzardz";

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  store.dispatch(networksActions.setCurrent(MAINNET));
  addTestAccount(store, first);
  addTestAccount(store, second);
  const balances = [usd, tether, tezzard];
  setTokenBalancesData(queryClient, MAINNET, balances);
  mergeTokensData(
    queryClient,
    MAINNET,
    balances.map(balance => balance.token)
  );
});

// What the signed-in shell does with the shortcut.
const Shell = () => {
  useAssetSearchShortcut(useOpenAssetSearch());
  return null;
};

const field = () => screen.findByRole("combobox", { name: "Search tokens and NFTs" });

const openFromButton = async () => {
  const user = userEvent.setup();
  render(<AssetSearchButton />, { store, queryClient });
  await user.click(screen.getByRole("button", { name: "Search tokens and NFTs" }));
  return user;
};

describe("the asset search of the desktop app", () => {
  it("opens from its button, which names the shortcut, over every account's assets", async () => {
    const user = userEvent.setup();
    render(<AssetSearchButton />, { store, queryClient });
    const button = screen.getByRole("button", { name: "Search tokens and NFTs" });
    expect(button).toHaveAttribute("aria-keyshortcuts", "Control+K");

    await user.click(button);

    expect(await field()).toHaveFocus();
    expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual([
      `uUSDyouves uUSD${formatPkh(mockContractAddress(0).pkh)} · ${first.label}0.0001`,
      `uUSDTTether${formatPkh(mockContractAddress(1).pkh)} · ${second.label}0.0001`,
      `Tezzard #42Tezzardz · ${second.label}1`,
    ]);
  });

  it("opens with Ctrl+K", async () => {
    render(<Shell />, { store, queryClient });

    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true })
      );
    });

    expect(await field()).toHaveFocus();
  });

  it("opens the send form for a chosen token, from the account that holds it", async () => {
    const user = await openFromButton();

    await user.type(await field(), "tether");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());
    const element: unknown = dynamicModalContextMock.openWith.mock.lastCall?.[0];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what openWith was given
    const form = element as ReactElement<Record<string, unknown>>;
    expect(form.type).toBe(SendTokenFormPage);
    expect(form.props).toMatchObject({
      sender: second,
      token: { type: "fa2", contract: mockContractAddress(1).pkh, balance: "1" },
    });
  });

  it("opens a chosen NFT in the drawer of the accounts page", async () => {
    const user = await openFromButton();

    await user.type(await field(), "tezzardz");
    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(window.location.hash).toBe(
        `#/home/${second.address.pkh}/${mockContractAddress(2).pkh}%3A2`
      )
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
