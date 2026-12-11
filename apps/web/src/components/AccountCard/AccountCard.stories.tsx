import { Box } from "@maroni/components/ui";
import { type ArgTypes, type Meta, type StoryObj } from "@storybook/react";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  MaroniStoreProvider,
  accountsActions,
  makeQueryClient,
  makeStore,
  setConversionRateData,
} from "@maroni/state";

import { AccountCard } from "./AccountCard";
import { type MockAccountType, mockAccount, mockAccountTypes } from "../../utils/storybook";

type StoryProps = {
  accountType: MockAccountType;
  balance: number;
  label: string;
};

const defaultArgs = {
  label: "Account",
  balance: 1,
  accountType: "mnemonic" as const,
};

const argTypes: Partial<ArgTypes<StoryProps>> = {
  balance: { control: { type: "number" }, description: "(-1 for undefined)" },
  accountType: {
    options: mockAccountTypes,
    control: { type: "select" },
  },
};

const meta: Meta<StoryProps> = {
  component: AccountCard as unknown as NonNullable<Meta<StoryProps>["component"]>,
  title: "AccountCard",
  argTypes,
  parameters: {
    layout: "padded",
  },
  args: defaultArgs,
  render: ({ label, balance, accountType }) => {
    const store = makeStore();
    const queryClient = makeQueryClient();

    const account = mockAccount({ label, balance, accountType, store, queryClient });

    store.dispatch(accountsActions.setCurrent(account.address.pkh));
    setConversionRateData(queryClient, 2.44);

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <Box width="100%" maxWidth={{ md: "600px" }}>
            <AccountCard />
          </Box>
        </MaroniStoreProvider>
      </QueryClientProvider>
    );
  },
};

export default meta;

export const Default: StoryObj<StoryProps> = {};
