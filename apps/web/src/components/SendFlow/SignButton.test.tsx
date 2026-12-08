import { type SecretKeyAccount } from "@maroni/core";
import {
  type MaroniStore,
  makeQueryClient,
  makeStore,
  setProtocolSettingsData,
} from "@maroni/state";
import { MAINNET, parseImplicitPkh } from "@maroni/tezos";
import { FormProvider, useForm } from "react-hook-form";

import { SignButton } from "./SignButton";
import { act, render, screen, userEvent } from "../../testUtils";

const TZ5_ACCOUNT: SecretKeyAccount = {
  type: "secret_key",
  label: "PQ Account",
  curve: "mldsa44",
  address: parseImplicitPkh("tz5M24YCr6jPP3Uk5zkiPjtMkWC3tdok7YXg"),
  pk: "mdpk1test",
};

const Wrapper = ({
  signer,
  isOffChainSign = false,
}: {
  signer: SecretKeyAccount;
  isOffChainSign?: boolean;
}) => {
  const form = useForm({ mode: "onChange" });
  return (
    <FormProvider {...form}>
      <SignButton isOffChainSign={isOffChainSign} onSubmit={vi.fn()} signer={signer} />
    </FormProvider>
  );
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<SignButton /> tz5 guard", () => {
  it("disables signing and shows a notice when tz5 is disabled on the network", async () => {
    const user = userEvent.setup();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: false,
    });

    render(<Wrapper signer={TZ5_ACCOUNT} />, { store, queryClient });

    await act(() => user.type(screen.getByTestId("password"), "12345678"));
    await act(() => user.tab());

    expect(screen.getByTestId("tz5-disabled-notice")).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirm transaction" })).toBeDisabled();
  });

  it("enables signing when tz5_account_enable is true on the network", async () => {
    const user = userEvent.setup();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: true,
    });

    render(<Wrapper signer={TZ5_ACCOUNT} />, { store, queryClient });

    await act(() => user.type(screen.getByTestId("password"), "12345678"));
    await act(() => user.tab());

    expect(screen.queryByTestId("tz5-disabled-notice")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm transaction" })).toBeEnabled();
  });

  it("allows off-chain payload signing for tz5 even when tz5_account_enable is false", async () => {
    const user = userEvent.setup();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: false,
    });

    render(<Wrapper isOffChainSign signer={TZ5_ACCOUNT} />, { store, queryClient });

    await act(() => user.type(screen.getByTestId("password"), "12345678"));
    await act(() => user.tab());

    expect(screen.queryByTestId("tz5-disabled-notice")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm transaction" })).toBeEnabled();
  });
});
