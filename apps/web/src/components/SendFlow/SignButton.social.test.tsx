import { mockSocialAccount } from "@maroni/core";
import * as Auth from "@maroni/social-auth";
import { mockToast } from "@maroni/state";
import { MAINNET, getPublicKeyPairFromSk, parseImplicitPkh } from "@maroni/tezos";
import { type TezosToolkit } from "@taquito/taquito";

import { SignButton } from "./SignButton";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";

vi.mock("@maroni/social-auth", async importOriginal => ({
  ...(await importOriginal<typeof Auth>()),
  forIDP: vi.fn(),
}));

const SIGNER_SECRET_KEY =
  "edskRk1hRPhBCsGRDfqRBKDY5ecPKLfBhQDC4MvmWwa8i8dXUiGEyWJ7vUDjFo1k59PHfRrQKSEM9ieJNH3FbqrrDFg18ZZorh";
const OTHER_SECRET_KEY =
  "edskRicpWcBughiZrP7jDEXse7gMSwa1HG6CEEHZa9y6eBYfpoAii3BqFdemgfpehhbGjxgkPpECxqcCQReGNLsAsh46TwGDEA";

const mockCredentials = (secretKey: string) =>
  vi.mocked(Auth.forIDP).mockReturnValue({
    getCredentials: () =>
      Promise.resolve({ secretKey, name: "Name", id: "id", email: "email@example.com" }),
  } as unknown as ReturnType<typeof Auth.forIDP>);

const Wrapper = ({ onSubmit }: { onSubmit: (toolkit: TezosToolkit) => Promise<void> }) => (
  <SignButton network={MAINNET} onSubmit={onSubmit} signer={signer} />
);

let signer: ReturnType<typeof mockSocialAccount>;

beforeEach(async () => {
  const { pkh } = await getPublicKeyPairFromSk(SIGNER_SECRET_KEY);
  signer = { ...mockSocialAccount(0), address: parseImplicitPkh(pkh) };
});

describe("<SignButton /> social signing", () => {
  it("does not sign when the user signs in with a different account", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((_toolkit: TezosToolkit) => Promise.resolve());
    mockCredentials(OTHER_SECRET_KEY);

    render(<Wrapper onSubmit={onSubmit} />);

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "You're signed in with an account that doesn't own this wallet account. Nothing was signed. Sign in with the account you used when you added it.",
        })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("signs when the user signs in with the account of the signer", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((_toolkit: TezosToolkit) => Promise.resolve());
    mockCredentials(SIGNER_SECRET_KEY);

    render(<Wrapper onSubmit={onSubmit} />);

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const toolkit = onSubmit.mock.lastCall?.[0];
    await expect(toolkit?.signer.publicKeyHash()).resolves.toEqual(signer.address.pkh);
    expect(mockToast).not.toHaveBeenCalledWith(expect.objectContaining({ status: "error" }));
  });
});
