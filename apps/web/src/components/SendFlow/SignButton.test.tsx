import {
  type ImplicitAccount,
  type SecretKeyAccount,
  type SocialAccount,
  mockSocialAccount,
} from "@maroni/core";
import { forIDP } from "@maroni/social-auth";
import {
  type MaroniStore,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mockToast,
  setProtocolSettingsData,
} from "@maroni/state";
import { MAINNET, getPublicKeyPairFromSk, parseImplicitPkh } from "@maroni/tezos";
import { FormProvider, useForm } from "react-hook-form";

import { SignButton } from "./SignButton";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";

vi.mock("@maroni/social-auth", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  forIDP: vi.fn(),
}));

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
  onSubmit = vi.fn(),
}: {
  signer: ImplicitAccount;
  isOffChainSign?: boolean;
  onSubmit?: () => Promise<void>;
}) => {
  const form = useForm({ mode: "onChange" });
  return (
    <FormProvider {...form}>
      <SignButton isOffChainSign={isOffChainSign} onSubmit={onSubmit} signer={signer} />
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

describe("<SignButton /> for a social account", () => {
  // Public test fixtures from the repository, not real wallets.
  const KEY = "spsk24EJohZHJkZnWEzj3w9wE7BFARpFmq5WAo9oTtqjdJ2t4pyoB3";
  const OTHER_KEY = "spsk2jm29sHC99HDi64VBpSwEMZRQ7WfHdvQPVMZCkyWyR4spBrtRW";
  let renamed: SocialAccount;

  const signInWith = (secretKey: string, email: string) =>
    vi.mocked(forIDP).mockReturnValue({
      getCredentials: () => Promise.resolve({ secretKey, id: email, email, name: "Dana K" }),
    } as unknown as ReturnType<typeof forIDP>);

  beforeAll(async () => {
    const { pk, pkh } = await getPublicKeyPairFromSk(KEY);
    // Added before the identity was stored, then renamed: nothing to recover it from.
    renamed = { ...mockSocialAccount(0, "Main"), pk, address: { type: "implicit", pkh } };
  });

  beforeEach(() => {
    addTestAccount(store, renamed);
  });

  it("records who signed in when the sign-in opens this account", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    signInWith(KEY, "dana.k@example.com");
    render(<Wrapper onSubmit={onSubmit} signer={renamed} />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(store.getState().accounts.items).toEqual([
      { ...renamed, signInIdentity: "dana.k@example.com" },
    ]);
    expect(JSON.stringify(store.getState())).not.toContain(KEY);
  });

  it("leaves the account alone when the sign-in opens a different one", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    signInWith(OTHER_KEY, "other@example.com");
    render(<Wrapper onSubmit={onSubmit} signer={renamed} />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    // Signing is refused, and the stored identity stays as it was.
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ status: "error" }))
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(store.getState().accounts.items).toEqual([renamed]);
  });
});
