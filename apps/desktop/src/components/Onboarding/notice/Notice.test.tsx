import { generate24WordMnemonic } from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { Notice } from "./Notice";
import { act, render, screen, userEvent } from "../../../mocks/testUtils";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  generate24WordMnemonic: vi.fn(),
}));

const generate24WordMnemonicMock = vi.mocked(generate24WordMnemonic);
const goToStepMock = vi.fn();

describe("<Eula />", () => {
  describe("When shown", () => {
    test("press 'I understand'", async () => {
      const user = userEvent.setup();
      generate24WordMnemonicMock.mockResolvedValue(mnemonic1);
      render(<Notice goToStep={goToStepMock} />);

      await act(() => user.click(screen.getByRole("button", { name: "I understand" })));

      expect(goToStepMock).toHaveBeenCalledWith({
        type: "showSeedphrase",
        account: { type: "mnemonic", mnemonic: mnemonic1 },
      });
    });

    test("press 'I already have a Seed Phrase'", async () => {
      const user = userEvent.setup();
      render(<Notice goToStep={goToStepMock} />);

      await act(() =>
        user.click(
          screen.getByRole("button", {
            name: "I already have a Seed Phrase",
          })
        )
      );

      expect(goToStepMock).toHaveBeenCalledWith({ type: "restoreMnemonic" });
    });
  });
});
