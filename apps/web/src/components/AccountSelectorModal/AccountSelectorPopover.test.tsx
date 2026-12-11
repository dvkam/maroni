import { type LinkProps } from "@maroni/components/ui";
import {
  type LedgerAccount,
  type SecretKeyAccount,
  type SocialAccount,
  mockImplicitAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { useSelectedNetwork } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { AccountInfoModal } from "./AccountInfoModal";
import { AccountSelectorPopover } from "./AccountSelectorPopover";
import { RemoveAccountModal } from "./RemoveAccountModal";
import { RenameAccountPage } from "./RenameAccountModal";
import { act, dynamicModalContextMock, render, screen, userEvent, waitFor } from "../../testUtils";
import { SocialKeyBackupModal } from "../SocialKeyBackup";

// Opening the key backup loads sign-in code; keep the real provider SDK out of this test.
vi.mock("@maroni/social-auth", () => ({ forIDP: vi.fn() }));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useSelectedNetwork: vi.fn(),
}));

const mockAccount = mockImplicitAccount(0, "social");
const mockLinkHandler = vi.fn();

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  Link: (props: LinkProps) => {
    mockLinkHandler(props);
    return <div>{props.children}</div>;
  },
}));

describe("AccountSelectorPopover", () => {
  beforeEach(() => {
    vi.mocked(useSelectedNetwork).mockReturnValue(MAINNET);
  });

  it("renders correctly with initial values", () => {
    render(<AccountSelectorPopover account={mockAccount} />);

    expect(screen.getByLabelText("Account actions")).toBeVisible();
  });

  it("displays popover content when trigger is clicked", async () => {
    render(<AccountSelectorPopover account={mockAccount} />);
    const user = userEvent.setup();

    await act(() => user.click(screen.getByLabelText("Account actions")));

    await waitFor(() => expect(screen.getByText("Account info")).toBeVisible());
    expect(screen.getByText("Rename")).toBeVisible();
    expect(screen.getByText("Remove")).toBeVisible();
    expect(screen.getByText("View in TzKT")).toBeVisible();
  });

  it("opens AccountInfoModal when 'Account Info' button is clicked", async () => {
    const { openWith } = dynamicModalContextMock;
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={mockAccount} />);

    await act(async () => {
      await user.click(screen.getByLabelText("Account actions"));
      await user.click(screen.getByText("Account info"));
    });

    expect(openWith).toHaveBeenCalledWith(<AccountInfoModal account={mockAccount} />);
  });

  it("opens RenameAccountPage when 'Rename' button is clicked", async () => {
    const { openWith } = dynamicModalContextMock;
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={mockAccount} />);

    await act(async () => {
      await user.click(screen.getByLabelText("Account actions"));
      await user.click(screen.getByText("Rename"));
    });

    expect(openWith).toHaveBeenCalledWith(<RenameAccountPage account={mockAccount} />);
  });

  it("opens RemoveAccountModal when 'Remove' button is clicked", async () => {
    const { openWith } = dynamicModalContextMock;
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={mockAccount} />);

    await act(async () => {
      await user.click(screen.getByLabelText("Account actions"));
      await user.click(screen.getByText("Remove"));
    });

    expect(openWith).toHaveBeenCalledWith(
      <RemoveAccountModal
        account={mockAccount as SocialAccount | LedgerAccount | SecretKeyAccount}
      />
    );
  });

  it("disables 'Remove' button for mnemonic account", async () => {
    const mnemonicAccount = mockMnemonicAccount(0);
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={mnemonicAccount} />);

    await act(() => user.click(screen.getByLabelText("Account actions")));
    await waitFor(() => expect(screen.queryByText("Remove")).not.toBeInTheDocument());
  });

  it("disables 'Remove' button for multisig account", async () => {
    const multisigAccount = mockMultisigAccount(0);
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={multisigAccount} />);

    await act(() => user.click(screen.getByLabelText("Account actions")));
    await waitFor(() => expect(screen.queryByText("Remove")).not.toBeInTheDocument());
  });

  it("offers 'Back up secret key' for a social account without a backup", async () => {
    const { openWith } = dynamicModalContextMock;
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={mockAccount} />);

    await act(async () => {
      await user.click(screen.getByLabelText("Account actions"));
      await user.click(screen.getByText("Back up secret key"));
    });

    expect(openWith).toHaveBeenCalledWith(
      <SocialKeyBackupModal account={mockAccount as SocialAccount} />
    );
  });

  it.each([
    ["a backed-up social", { ...mockSocialAccount(0), backedUpAt: "2026-12-09T10:00:00.000Z" }],
    ["a mnemonic", mockMnemonicAccount(0)],
    ["a ledger", mockLedgerAccount(0)],
    ["a secret key", mockSecretKeyAccount(0)],
    ["a multisig", mockMultisigAccount(0)],
  ])("has no 'Back up secret key' item for %s account", async (_, account) => {
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={account} />);

    await act(() => user.click(screen.getByLabelText("Account actions")));
    await waitFor(() => expect(screen.getByText("Account info")).toBeVisible());
    expect(screen.queryByText("Back up secret key")).not.toBeInTheDocument();
  });

  it("opens correct URL in new tab when 'View in TzKT' button is clicked", async () => {
    const user = userEvent.setup();

    render(<AccountSelectorPopover account={mockAccount} />);

    await act(async () => {
      await user.click(screen.getByLabelText("Account actions"));
      await user.click(screen.getByText("View in TzKT"));
    });

    expect(mockLinkHandler).toHaveBeenCalledWith(
      expect.objectContaining({ href: `https://tzkt.io/${mockAccount.address.pkh}` })
    );
  });
});
