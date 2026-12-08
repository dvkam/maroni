import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore } from "@maroni/state";

import { useHandleVerify } from "./useHandleVerify";
import { VerificationInfoModal } from "./VerificationInfoModal";
import { VerifyMessage } from "./VerifyMessage";
import { dynamicModalContextMock, render, screen, userEvent } from "../../../testUtils";

let store: MaroniStore;

vi.mock("./useHandleVerify.tsx", () => ({
  useHandleVerify: vi.fn(),
}));

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, mockMnemonicAccount(0, { isVerified: false }));
});

describe("<VerifyMessage />", () => {
  it("renders correctly", () => {
    render(<VerifyMessage />);

    expect(screen.getByText("Verify your account")).toBeVisible();
    expect(
      screen.getByText(
        "Please verify your account, to unlock all features and keep your account secure."
      )
    ).toBeVisible();
    expect(screen.getByText("How does verification work?")).toBeVisible();
  });

  it("opens verification info modal", async () => {
    const { openWith } = dynamicModalContextMock;
    const user = userEvent.setup();
    render(<VerifyMessage />);

    await user.click(screen.getByText("How does verification work?"));

    expect(openWith).toHaveBeenCalledWith(<VerificationInfoModal />);
  });

  it("calls handleVerify when Verify Now is clicked", async () => {
    const mockHandleVerify = vi.fn();
    vi.mocked(useHandleVerify).mockReturnValue(mockHandleVerify);

    const user = userEvent.setup();
    render(<VerifyMessage />);

    await user.click(screen.getByText("Verify now"));

    expect(mockHandleVerify).toHaveBeenCalled();
  });
});
