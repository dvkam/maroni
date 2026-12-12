import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { mockFA2TokenRaw, mockMnemonicAccount, mockNFTRaw } from "@maroni/core";
import {
  type AssetSearch,
  type AssetSearchFilter,
  type MaroniStore,
  MaroniStoreProvider,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  networksActions,
  setTokenBalancesData,
} from "@maroni/state";
import type * as State from "@maroni/state";
import { MAINNET, type RawPkh, formatPkh, mockContractAddress } from "@maroni/tezos";
import { type RawTzktTokenBalance } from "@maroni/tzkt";
import { type PropsWithChildren } from "react";

import {
  ASSET_SEARCH_RESULT_LIMIT,
  type AssetSearchChoice,
  AssetSearchPalette,
} from "./AssetSearchPalette";
import {
  DynamicModalContext,
  useDynamicModal,
  useDynamicModalContext,
} from "../components/DynamicDisclosure";
import { Button } from "../ui";

// Lets a test replace what the search returns, to give the palette more results than a wallet
// in a test needs to hold. Every other test searches for real.
const stub = vi.hoisted(() => ({
  search: undefined as AssetSearch | undefined,
  filters: [] as AssetSearchFilter[],
}));
vi.mock("@maroni/state", async importOriginal => {
  const actual = await importOriginal<typeof State>();
  return {
    ...actual,
    useAssetSearch: (query: string, filter: AssetSearchFilter) => {
      stub.filters.push(filter);
      const search = actual.useAssetSearch(query, filter);
      return stub.search ?? search;
    },
  };
});

const alice = mockMnemonicAccount(0);
const bob = mockMnemonicAccount(1);

// The tokens of the search logic's own ranking test, held by Alice, and an NFT held by Bob.
const exact = mockFA2TokenRaw(0, alice.address.pkh, { symbol: "uUSD", name: "youves uUSD" });
const prefix = mockFA2TokenRaw(1, alice.address.pkh, { symbol: "uUSDT", name: "Tether" });
const mention = mockFA2TokenRaw(2, alice.address.pkh, {
  symbol: "LP",
  name: "Liquidity for uusd and tez",
});
const tezzard = mockNFTRaw(3, bob.address.pkh, { name: "Tezzard #42", symbol: "" });
tezzard.token.contract.alias = "Tezzardz";

let store: MaroniStore;
let queryClient: QueryClient;
let chosen: AssetSearchChoice[];

const hold = (balances: RawTzktTokenBalance[]) => {
  setTokenBalancesData(queryClient, MAINNET, balances);
  mergeTokensData(
    queryClient,
    MAINNET,
    balances.map(balance => balance.token)
  );
};

const Opener = ({
  accountPkh,
  initialQuery,
}: {
  accountPkh: RawPkh | undefined;
  initialQuery: string | undefined;
}) => {
  const { openWith } = useDynamicModalContext();
  return (
    <Button
      onClick={() => {
        void openWith(
          <AssetSearchPalette
            accountPkh={accountPkh}
            initialQuery={initialQuery}
            onChoose={choice => {
              chosen.push(choice);
            }}
            renderTokenIcon={contract => <img alt="" data-testid={`icon-${contract}`} />}
          />,
          { modalId: "asset-search", motionPreset: "none", size: "palette" }
        );
      }}
    >
      Open search
    </Button>
  );
};

// The apps render their modal inside the store, as this does.
const ModalHost = ({ children }: PropsWithChildren) => {
  const modal = useDynamicModal();
  return (
    <DynamicModalContext value={modal}>
      {children}
      {modal.content}
    </DynamicModalContext>
  );
};

const openPalette = async (accountPkh?: RawPkh, initialQuery?: string) => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={queryClient}>
      <MaroniStoreProvider store={store}>
        <ModalHost>
          <Opener accountPkh={accountPkh} initialQuery={initialQuery} />
        </ModalHost>
      </MaroniStoreProvider>
    </QueryClientProvider>
  );
  await user.click(screen.getByRole("button", { name: "Open search" }));
  return user;
};

const field = () => screen.getByRole("combobox", { name: "Search tokens and NFTs" });

// The first line of each result: the symbol of a token, the name of an NFT.
const titles = () =>
  screen
    .queryAllByRole("option")
    .map(option => option.children[1]?.children[0]?.firstChild?.textContent);

const status = () => document.querySelector('[aria-live="polite"]');

const selected = () =>
  screen
    .getAllByRole("option")
    .findIndex(option => option.getAttribute("aria-selected") === "true");

const typeQuery = async (user: ReturnType<typeof userEvent.setup>, query: string) => {
  await user.clear(field());
  await user.type(field(), query);
};

beforeEach(() => {
  stub.search = undefined;
  stub.filters = [];
  chosen = [];
  store = makeStore();
  queryClient = makeQueryClient();
  store.dispatch(networksActions.setCurrent(MAINNET));
  addTestAccount(store, alice);
  addTestAccount(store, bob);
  hold([exact, prefix, mention, tezzard]);
});

describe("<AssetSearchPalette />", () => {
  it("opens with the focus in its field and the wallet's first assets under it", async () => {
    await openPalette();

    expect(screen.getByRole("dialog", { name: "Search tokens and NFTs" })).toBeVisible();
    expect(field()).toHaveFocus();
    expect(field()).toHaveAttribute("aria-expanded", "true");
    expect(titles()).toEqual(["uUSD", "uUSDT", "LP", "Tezzard #42"]);
    expect(status()).toHaveTextContent("Search by symbol, name, contract, token ID or collection.");
  });

  it("finds an asset by symbol, name, contract and collection, ranked as the search ranks", async () => {
    const user = await openPalette();

    await typeQuery(user, "uusd");
    // The exact symbol, then a symbol that starts with it, then a name that mentions it.
    expect(titles()).toEqual(["uUSD", "uUSDT", "LP"]);
    expect(status()).toHaveTextContent("3 results");

    await typeQuery(user, "tether");
    expect(titles()).toEqual(["uUSDT"]);

    await typeQuery(user, mockContractAddress(2).pkh.slice(0, 12));
    expect(titles()).toEqual(["LP"]);

    await typeQuery(user, "tezzardz");
    expect(titles()).toEqual(["Tezzard #42"]);
    expect(status()).toHaveTextContent("1 result");
  });

  it("opens with a query typed in, its results under it, and chooses none", async () => {
    const user = await openPalette(undefined, "tether");

    expect(field()).toHaveValue("tether");
    expect(field()).toHaveFocus();
    expect(titles()).toEqual(["uUSDT"]);
    expect(status()).toHaveTextContent("1 result");
    expect(chosen).toEqual([]);

    // The person goes on from there.
    await typeQuery(user, "tezz");
    expect(titles()).toEqual(["Tezzard #42"]);
  });

  it("shows what identifies each asset and the account that holds it", async () => {
    const user = await openPalette();

    await typeQuery(user, "tez");

    const [lp, nft] = screen.getAllByRole("option");
    const lpContract = mockContractAddress(2).pkh;
    expect(within(lp!).getByText("Liquidity for uusd and tez")).toBeVisible();
    expect(within(lp!).getByTestId(`icon-${lpContract}`)).toBeInTheDocument();
    const lpDetail = within(lp!).getByText(`${formatPkh(lpContract)} · ${alice.label}`);
    expect(lpDetail).toBeVisible();
    // What identifies the asset is secondary text.
    expect(lpDetail).toHaveStyle({ color: "var(--maroni-color-text-secondary)" });
    // Four decimals for the token, a count for the NFT.
    expect(within(lp!).getByText("0.0001")).toBeVisible();
    expect(within(nft!).getByText(`Tezzardz · ${bob.label}`)).toBeVisible();
    expect(within(nft!).getByText("1")).toBeVisible();
  });

  it("leaves the account out when it searches one account only", async () => {
    const user = await openPalette(alice.address.pkh);

    expect(titles()).toEqual(["uUSD", "uUSDT", "LP"]);
    await typeQuery(user, "tez");

    expect(titles()).toEqual(["LP"]);
    expect(screen.getByText(formatPkh(mockContractAddress(2).pkh))).toBeVisible();
  });

  it("moves through the results with the arrow keys, Home and End, with the focus in the field", async () => {
    const user = await openPalette();

    expect(selected()).toBe(0);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(selected()).toBe(2);
    expect(field()).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[2]!.id);
    await user.keyboard("{ArrowUp}");
    expect(selected()).toBe(1);
    await user.keyboard("{End}");
    expect(selected()).toBe(3);
    // The last result is as far as it goes, and so is the first.
    await user.keyboard("{ArrowDown}");
    expect(selected()).toBe(3);
    await user.keyboard("{Home}{ArrowUp}");
    expect(selected()).toBe(0);
    expect(field()).toHaveFocus();

    // A new query starts again at its best match.
    await user.keyboard("{ArrowDown}");
    await user.type(field(), "u");
    expect(selected()).toBe(0);
  });

  it("chooses the active result with Enter, and closes", async () => {
    const user = await openPalette();

    await typeQuery(user, "tezz");
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(chosen.map(({ owner, asset }) => [owner, asset])).toEqual([
      [
        bob.address.pkh,
        expect.objectContaining({
          type: "nft",
          contract: mockContractAddress(3).pkh,
          balance: "1",
        }),
      ],
    ]);
  });

  it("chooses a result that is clicked, and closes", async () => {
    const user = await openPalette();

    await user.click(screen.getAllByRole("option")[1]!);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(chosen.map(({ owner, asset }) => [owner, asset.type, asset.contract])).toEqual([
      [alice.address.pkh, "fa2", mockContractAddress(1).pkh],
    ]);
  });

  it("closes with Escape and gives the focus back to what had it", async () => {
    const user = await openPalette();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open search" })).toHaveFocus();
    expect(chosen).toEqual([]);
  });

  it("says when nothing matches, and when there is nothing to search", async () => {
    const user = await openPalette();

    await typeQuery(user, "orange");

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(field()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Nothing found for “orange”.")).toBeVisible();
    expect(status()).toHaveTextContent("No results");

    act(() => hold([]));
    await user.clear(field());
    expect(screen.getByText("No tokens or NFTs yet.")).toBeVisible();
    expect(status()).toBeEmptyDOMElement();
  });

  it("renders no more than a few results however many match", async () => {
    stub.search = {
      catalogSize: 10_000,
      total: 10_000,
      matches: Array.from({ length: 10_000 }, (_, position) => ({
        score: 15,
        asset: {
          key: `${alice.address.pkh}:${position}`,
          kind: "token" as const,
          accountPkh: alice.address.pkh,
          contract: exact.token.contract.address,
          contractAlias: "",
          tokenId: exact.token.tokenId,
          symbol: "uUSD",
          name: "youves uUSD",
          balance: "1",
          tags: [],
        },
      })),
    };
    const user = await openPalette();

    await user.type(field(), "u");

    expect(screen.getAllByRole("option")).toHaveLength(ASSET_SEARCH_RESULT_LIMIT);
    expect(status()).toHaveTextContent("8 of 10,000 results. Type more to narrow them down.");
    // It only ever asks the search for that many.
    expect(new Set(stub.filters.map(filter => filter.limit))).toEqual(
      new Set([ASSET_SEARCH_RESULT_LIMIT])
    );
  });

  it("searches without a network request", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const user = await openPalette();

    await user.type(field(), "liquidity tez");

    expect(titles()).toEqual(["LP"]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
