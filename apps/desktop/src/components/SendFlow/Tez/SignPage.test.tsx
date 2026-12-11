import { Modal } from "@maroni/components/ui";
import {
  NetworkMismatchError,
  executeOperations,
  makeAccountOperations,
  mockImplicitAccount,
  mockMnemonicAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  makeStore,
  mockToast,
  networksActions,
  useGetSecretKey,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, SHADOWNET, TEZ, makeToolkit, mockImplicitAddress } from "@maroni/tezos";
import { TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";

import { SignPage } from "./SignPage";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";
import { type SignPageProps } from "../utils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  executeOperations: vi.fn(),
}));

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useGetSecretKey: vi.fn(),
}));

const fixture = (props: SignPageProps) => (
  <Modal isOpen={true} onClose={() => {}}>
    <SignPage {...props} />
  </Modal>
);

const props: SignPageProps = {
  operations: {
    ...makeAccountOperations(mockImplicitAccount(0), mockImplicitAccount(0), [
      {
        type: "tez",
        amount: "1000000",
        recipient: mockImplicitAddress(1),
      },
    ]),
    network: MAINNET,
    estimates: [executeParams({ fee: 1234567 })],
  },
  mode: "single",
  data: undefined,
};

describe("<SignPage />", () => {
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, mockMnemonicAccount(0));
  });

  describe("fee", () => {
    it("displays the fee in tez", async () => {
      render(fixture(props), { store });

      await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
    });
  });

  describe("network", () => {
    it("names the network the operation was prepared on, not the one selected since", async () => {
      render(fixture(props), { store });
      await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));

      expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Mainnet$/);
    });
  });

  describe("signing", () => {
    const toolkit = new TezosToolkit(MAINNET.rpcUrl);

    beforeEach(() => {
      vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
      vi.mocked(makeToolkit).mockResolvedValue(toolkit);
    });

    // The page is prepared on Mainnet; another network is selected while it is open.
    const signAfterSwitchingNetwork = async () => {
      const user = userEvent.setup();
      render(fixture(props), { store });
      await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));

      await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
      const signButton = screen.getByRole("button", { name: "Confirm Transaction" });
      await waitFor(() => expect(signButton).toBeEnabled());
      await act(() => user.click(signButton));
    };

    it("signs on the network the operation was prepared on, not the one selected since", async () => {
      vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);

      await signAfterSwitchingNetwork();

      await waitFor(() => expect(executeOperations).toHaveBeenCalledTimes(1));
      expect(makeToolkit).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ network: MAINNET })
      );
      expect(executeOperations).toHaveBeenCalledWith(
        expect.objectContaining({ network: MAINNET }),
        toolkit
      );
    });

    it("tells the user when the operation would be sent on another network", async () => {
      vi.mocked(executeOperations).mockRejectedValue(
        new NetworkMismatchError("mainnet", "shadownet")
      );

      await signAfterSwitchingNetwork();

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            status: "error",
            description:
              "This was prepared on mainnet, but it is being sent on shadownet. Nothing was sent. Close this and prepare it again.",
          })
        )
      );
    });
  });
});
