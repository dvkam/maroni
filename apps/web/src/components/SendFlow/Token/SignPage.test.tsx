import { Modal } from "@maroni/components/ui";
import {
  type FA12TokenBalance,
  type FA2TokenBalance,
  makeAccountOperations,
  mockFA2Token,
  mockImplicitAccount,
  mockMnemonicAccount,
} from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, TEZ, parseContractPkh } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { render, screen, waitFor } from "../../../testUtils";
import { type SignPageProps } from "../utils";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(),
}));

const fixture = (props: SignPageProps<{ token: FA12TokenBalance | FA2TokenBalance }>) => (
  <Modal isOpen={true} onClose={() => {}}>
    <SignPage {...props} />
  </Modal>
);

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, mockMnemonicAccount(0));
});

const mockAccount = mockMnemonicAccount(0);
const mockFAToken = mockFA2Token(0, mockAccount);
describe("<SignPage />", () => {
  const sender = mockImplicitAccount(0);
  const operations = {
    ...makeAccountOperations(sender, mockImplicitAccount(0), [
      {
        type: "fa2",
        amount: "10",
        sender: sender.address,
        recipient: mockImplicitAccount(1).address,
        contract: parseContractPkh(mockFAToken.contract),
        tokenId: mockFAToken.tokenId,
      },
    ]),
    network: MAINNET,
    estimates: [
      executeParams({
        fee: 1234567,
      }),
    ],
  };
  describe("fee", () => {
    it("displays the fee in tez", async () => {
      const props: SignPageProps<{
        token: FA12TokenBalance | FA2TokenBalance;
      }> = {
        operations,
        mode: "single",
        data: { token: mockFAToken },
      };
      render(fixture(props), { store });

      await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
    });
  });

  describe("token", () => {
    it("displays the correct symbol", async () => {
      const props: SignPageProps<{
        token: FA12TokenBalance | FA2TokenBalance;
      }> = {
        operations,
        mode: "single",
        data: { token: mockFAToken },
      };
      render(fixture(props), { store });

      await waitFor(() =>
        expect(screen.getByTestId("token-tile")).toHaveTextContent(
          mockFAToken.metadata?.symbol as string
        )
      );
    });

    it("displays the correct amount", async () => {
      const props: SignPageProps<{
        token: FA12TokenBalance | FA2TokenBalance;
      }> = {
        operations,
        mode: "single",
        data: { token: mockFA2Token(0, mockAccount, 1, 0) },
      };
      render(fixture(props), { store });

      await waitFor(() => expect(screen.getByTestId("pretty-number")).toHaveTextContent("10"));
    });
  });
});
