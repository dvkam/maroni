import { type QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { mockImplicitAccount, mockNFTToken } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  setTokenBalancesData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { NFTFilter } from "./NFTFilter";
import { useNFTFilter } from "./useNFTFilter";
import { render, screen, within } from "../../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
const account = mockImplicitAccount(0);
const address = account.address.pkh;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(address));
});

const TestComponent = () => {
  const { options, getCheckboxProps, selected } = useNFTFilter();
  return <NFTFilter getCheckboxProps={getCheckboxProps} options={options} selected={selected} />;
};

describe("NFTFilter", () => {
  it("renders filter button", () => {
    render(<TestComponent />, { store, queryClient });

    expect(screen.getByTestId("nft-filter-trigger")).toBeInTheDocument();
    expect(screen.getByText("Filter By")).toBeInTheDocument();
  });

  it("opens filter dropdown when button is clicked", async () => {
    const nfts = [
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[0].token.contract.alias = "Contract A";
    nfts[1].token.contract.alias = "Contract B";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const user = userEvent.setup();
    render(<TestComponent />, { store, queryClient });

    const filterButton = screen.getByTestId("nft-filter-trigger");
    await user.click(filterButton);

    expect(screen.getByTestId("nft-filter")).toBeInTheDocument();
    expect(screen.getByText("Contract A")).toBeInTheDocument();
    expect(screen.getByText("Contract B")).toBeInTheDocument();
  });

  it("displays selected filters as tags", async () => {
    const nfts = [
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[0].token.contract.alias = "Contract A";
    nfts[1].token.contract.alias = "Contract B";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const user = userEvent.setup();
    render(<TestComponent />, { store, queryClient });

    const filterButton = screen.getByTestId("nft-filter-trigger");
    await user.click(filterButton);

    const option = screen.getAllByTestId("nft-filter-option")[0]!;
    await user.click(option);

    expect(
      screen.getByTestId(`nft-filter-tag-${nfts[0].token.contract.address}`)
    ).toBeInTheDocument();
  });

  it("calls onChange when filter option is clicked", async () => {
    const nfts = [
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[0].token.contract.alias = "Contract A";
    nfts[1].token.contract.alias = "Contract B";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const user = userEvent.setup();
    render(<TestComponent />, { store, queryClient });

    const filterButton = screen.getByTestId("nft-filter-trigger");
    await user.click(filterButton);

    expect(
      screen.queryByTestId(`nft-filter-tag-${nfts[0].token.contract.address}`)
    ).not.toBeInTheDocument();

    const option = screen.getAllByTestId("nft-filter-option")[0]!;
    await user.click(option);

    expect(
      screen.getByTestId(`nft-filter-tag-${nfts[0].token.contract.address}`)
    ).toBeInTheDocument();
  });

  it("calls onChange when tag is clicked", async () => {
    const nfts = [
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[0].token.contract.alias = "Contract A";
    nfts[1].token.contract.alias = "Contract B";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const user = userEvent.setup();
    render(<TestComponent />, { store, queryClient });

    const filterButton = screen.getByTestId("nft-filter-trigger");
    await user.click(filterButton);

    const option = screen.getAllByTestId("nft-filter-option")[0]!;
    await user.click(option);

    const tagButton = screen.getByTestId(`nft-filter-tag-${nfts[0].token.contract.address}`);

    await user.click(tagButton);

    expect(
      screen.queryByTestId(`nft-filter-tag-${nfts[0].token.contract.address}`)
    ).not.toBeInTheDocument();

    await user.click(filterButton);

    const filterOptions = screen.getAllByTestId("nft-filter-option");
    const firstCheckboxOption = filterOptions[0]!;
    const firstCheckbox = within(firstCheckboxOption).getByRole("checkbox");
    expect(firstCheckbox).not.toBeChecked();
  });

  it("correctly marks options as checked based on selected array", async () => {
    const nfts = [
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[0].token.contract.alias = "Contract A";
    nfts[1].token.contract.alias = "Contract B";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const user = userEvent.setup();
    render(<TestComponent />, { store, queryClient });

    const filterButton = screen.getByTestId("nft-filter-trigger");
    await user.click(filterButton);

    const option = screen.getAllByTestId("nft-filter-option")[0]!;
    await user.click(option);

    const filterOptions = screen.getAllByTestId("nft-filter-option");

    const firstCheckboxOption = filterOptions[0]!;
    const firstCheckbox = within(firstCheckboxOption).getByRole("checkbox");
    expect(firstCheckbox).toBeChecked();

    const secondCheckboxOption = filterOptions[1]!;
    const secondCheckbox = within(secondCheckboxOption).getByRole("checkbox");
    expect(secondCheckbox).not.toBeChecked();
  });
});
