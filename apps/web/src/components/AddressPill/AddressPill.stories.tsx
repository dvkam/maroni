import type { Meta, StoryObj } from "@storybook/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { mockMultisigAccount } from "@maroni/core";
import {
  MaroniStoreProvider,
  addTestAccount,
  contactsActions,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  setBakersData,
} from "@maroni/state";
import { hedgehoge, uUSD } from "@maroni/test-utils";
import {
  type Address,
  MAINNET,
  mockContractAddress,
  mockImplicitAddress,
  parsePkh,
} from "@maroni/tezos";

import { AddressPill } from "./AddressPill";
import { dark, light } from "../../styles/colors";

const meta: Meta<typeof AddressPill> = {
  component: AddressPill,
  title: "AddressPill",
  parameters: {
    backgrounds: {
      default: "light",
      values: [
        {
          name: "light",
          value: light.grey.white,
        },
        {
          name: "dark",
          value: dark.grey.white,
        },
      ],
    },
  },
};
export default meta;

type Story = StoryObj<typeof AddressPill>;

const implicitAddress: Address = {
  type: "implicit",
  pkh: "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb",
};
const multisigAddress: Address = mockMultisigAccount(0).address;

const network = MAINNET;

export const OwnedAccount: Story = {
  args: {
    address: implicitAddress,
    mode: "no_icons",
  },
  decorators: Story => (
    <QueryClientProvider client={makeQueryClient()}>
      <MaroniStoreProvider store={makeStore()}>
        <Story />
      </MaroniStoreProvider>
    </QueryClientProvider>
  ),
};

export const MultisigAccount: Story = {
  args: {
    address: multisigAddress,
  },
  decorators: Story => {
    const store = makeStore();
    const queryClient = makeQueryClient();

    addTestAccount(store, mockMultisigAccount(0), queryClient);
    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export const FromContacts: Story = {
  args: {
    address: implicitAddress,
  },
  decorators: Story => {
    const store = makeStore();
    store.dispatch(
      contactsActions.upsert({
        name: "Test Contact",
        network: network.name,
        pkh: implicitAddress.pkh,
      })
    );
    return (
      <QueryClientProvider client={makeQueryClient()}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export const UnknownImplicit: Story = {
  args: {
    address: implicitAddress,
  },
  decorators: Story => (
    <QueryClientProvider client={makeQueryClient()}>
      <MaroniStoreProvider store={makeStore()}>
        <Story />
      </MaroniStoreProvider>
    </QueryClientProvider>
  ),
};

export const UnknownContract: Story = {
  args: {
    address: mockContractAddress(0),
  },
  decorators: Story => (
    <QueryClientProvider client={makeQueryClient()}>
      <MaroniStoreProvider store={makeStore()}>
        <Story />
      </MaroniStoreProvider>
    </QueryClientProvider>
  ),
};

export const Baker: Story = {
  args: {
    address: implicitAddress,
  },
  decorators: Story => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    setBakersData(queryClient, network, [
      { address: implicitAddress.pkh, name: "Test Baker", stakingBalance: 0 },
    ]);
    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export const UnknownFA2: Story = {
  args: {
    address: parsePkh("KT1QTcAXeefhJ3iXLurRt81WRKdv7YqyYFmo"),
  },
  decorators: Story => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    const tokenBalance = uUSD(mockImplicitAddress(0));
    mergeTokensData(queryClient, network, [tokenBalance.token]);

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export const FA2FromContacts: Story = {
  args: {
    address: parsePkh("KT1QTcAXeefhJ3iXLurRt81WRKdv7YqyYFmo"),
  },
  decorators: Story => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    const tokenBalance = uUSD(mockImplicitAddress(0));
    mergeTokensData(queryClient, network, [tokenBalance.token]);
    store.dispatch(
      contactsActions.upsert({
        name: "Known FA2 contract",
        network: network.name,
        pkh: tokenBalance.token.contract.address,
      })
    );

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export const UnknownFA12: Story = {
  args: {
    address: parsePkh("KT1G1cCRNBgQ48mVDjopHjEmTN5Sbtar8nn9"),
  },
  decorators: Story => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    const tokenBalance = hedgehoge(mockImplicitAddress(0));
    mergeTokensData(queryClient, network, [tokenBalance.token]);

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export const FA12FromContacts: Story = {
  args: {
    address: parsePkh("KT1G1cCRNBgQ48mVDjopHjEmTN5Sbtar8nn9"),
  },
  decorators: Story => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    const tokenBalance = hedgehoge(mockImplicitAddress(0));
    mergeTokensData(queryClient, network, [tokenBalance.token]);
    store.dispatch(
      contactsActions.upsert({
        name: "Known FA1.2 contract",
        network: network.name,
        pkh: tokenBalance.token.contract.address,
      })
    );

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Story />
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};
