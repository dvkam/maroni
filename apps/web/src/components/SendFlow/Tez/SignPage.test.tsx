import { Modal } from "@maroni/components/ui";
import { makeAccountOperations, mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { addTestAccount, makeStore } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { TEZ, mockImplicitAddress } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { render, screen, waitFor } from "../../../testUtils";
import { type SignPageProps } from "../utils";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(),
}));

const fixture = (props: SignPageProps) => (
  <Modal isOpen={true} onClose={() => {}}>
    <SignPage {...props} />
  </Modal>
);

describe("<SignPage />", () => {
  describe("fee", () => {
    it("displays the fee in tez", async () => {
      const store = makeStore();
      addTestAccount(store, mockMnemonicAccount(0));
      const props: SignPageProps = {
        operations: {
          ...makeAccountOperations(mockImplicitAccount(0), mockImplicitAccount(0), [
            {
              type: "tez",
              amount: "1000000",
              recipient: mockImplicitAddress(1),
            },
          ]),
          estimates: [executeParams({ fee: 1234567 })],
        },
        mode: "single",
        data: undefined,
      };
      render(fixture(props), { store });

      await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
    });
  });
});
