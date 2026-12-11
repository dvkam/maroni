import { mockImplicitAccount, mockSocialAccount } from "@maroni/core";
import { type MaroniStore, accountsActions, addTestAccount, makeStore } from "@maroni/state";

import { AccountInfoModal } from "./AccountInfoModal";
import {
  act,
  dynamicModalContextMock,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "../../testUtils";
import { SocialKeyBackupModal } from "../SocialKeyBackup";

// Opening the key backup loads sign-in code; keep the real provider SDK out of this test.
vi.mock("@maroni/social-auth", () => ({ forIDP: vi.fn() }));

const mockAccount = mockImplicitAccount(0);

describe("<AccountInfoModal />", () => {
  it("renders correctly with initial values", async () => {
    await renderInModal(<AccountInfoModal account={mockAccount} />);

    await waitFor(() => expect(screen.getByText("Account info")).toBeVisible());
    expect(
      screen.getByText(
        "You can receive tez or other digital assets by scanning or sharing this QR code"
      )
    ).toBeVisible();
    expect(screen.getByText(mockAccount.label)).toBeVisible();
    expect(screen.getByText(mockAccount.address.pkh)).toBeVisible();
    expect(screen.getByTestId("account-description")).toHaveTextContent("Seed phrase · Account 1");
  });

  it("displays 'Copied!' message in popover when button is clicked", async () => {
    const user = userEvent.setup();

    await renderInModal(<AccountInfoModal account={mockAccount} />);

    await act(() => user.click(screen.getByRole("button", { name: "Copy wallet address" })));

    await waitFor(() => expect(screen.getByText("Copied!")).toBeVisible());
  });

  describe("for a social account", () => {
    const social = mockSocialAccount(0, "dana.k@example.com");
    let store: MaroniStore;

    beforeEach(() => {
      store = makeStore();
      addTestAccount(store, social);
    });

    it("explains how the account is secured and that it is not backed up", async () => {
      await renderInModal(<AccountInfoModal account={social} />, store);

      expect(await screen.findByText("How this account is secured")).toBeVisible();
      expect(screen.getByText("Not backed up")).toBeVisible();
      expect(
        screen.getByText(
          "If this Google account is deleted, suspended or locked, the funds here can't be reached. Backing up takes about a minute."
        )
      ).toBeVisible();
      expect(screen.getByText(social.address.pkh)).toBeVisible();
    });

    it("says which sign-in opens it under the name, with the avatar left to the text", async () => {
      const renamed = { ...mockSocialAccount(1, "Main"), signInIdentity: "dana.k@example.com" };
      addTestAccount(store, renamed);
      await renderInModal(<AccountInfoModal account={renamed} />, store);

      expect(await screen.findByTestId("account-description")).toHaveTextContent(
        "Google · dana.k@example.com"
      );
      expect(screen.getByTestId("account-avatar")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByTestId("provider-badge")).toBeInTheDocument();
    });

    it("opens the key backup", async () => {
      const user = userEvent.setup();
      const { openWith } = dynamicModalContextMock;
      await renderInModal(<AccountInfoModal account={social} />, store);

      await act(() => user.click(screen.getByRole("button", { name: "Back up secret key" })));

      expect(openWith).toHaveBeenCalledWith(<SocialKeyBackupModal account={social} />);
    });

    it("keeps the QR code reachable", async () => {
      const user = userEvent.setup();
      await renderInModal(<AccountInfoModal account={social} />, store);

      await act(() => user.click(screen.getByRole("button", { name: "Show QR code" })));

      expect(screen.queryByText("How this account is secured")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Hide QR code" })).toBeVisible();
    });

    it("copies the full address and announces it", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText");
      await renderInModal(<AccountInfoModal account={social} />, store);

      await act(() => user.click(screen.getByRole("button", { name: /^Copy address/ })));

      expect(writeText).toHaveBeenCalledWith(social.address.pkh);
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Address copied"));
    });

    it("shows the backup once it is made, without reopening", async () => {
      await renderInModal(<AccountInfoModal account={social} />, store);
      await screen.findByText("Not backed up");

      act(() => {
        store.dispatch(
          accountsActions.setBackedUpAt({
            pkh: social.address.pkh,
            backedUpAt: "2026-12-09T10:00:00.000Z",
          })
        );
      });

      expect(await screen.findByText("Secret key backed up")).toBeVisible();
      expect(screen.getByText(/^Saved on /)).toBeVisible();
      expect(screen.getByRole("button", { name: "Back up secret key again" })).toBeVisible();
    });
  });
});
