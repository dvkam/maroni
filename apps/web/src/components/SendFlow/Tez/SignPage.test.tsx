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
  NONCE_NAME,
  PASSKEY_UNLOCK_KEY,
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
import { act, render, screen, userEvent, waitFor } from "../../../testUtils";
import { type SignPageProps } from "../utils";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(),
}));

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
      const signButton = screen.getByRole("button", { name: "Confirm transaction" });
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

    // A passkey opens only the stored wallet data; the seed phrase still needs the password.
    it("asks for the password in a tab that a passkey unlocked", async () => {
      sessionStorage.setItem(NONCE_NAME, "session key a passkey opened");
      localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed session key");
      const getSecretKey = vi.fn(async (_account: unknown, _password: string) =>
        Promise.resolve("secretKey")
      );
      vi.mocked(useGetSecretKey).mockReturnValue(getSecretKey);
      vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
      const user = userEvent.setup();
      render(fixture(props), { store });

      const signButton = screen.getByRole("button", { name: "Confirm transaction" });
      expect(screen.getByLabelText("Password")).toHaveValue("");
      expect(signButton).toBeDisabled();

      await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
      await waitFor(() => expect(signButton).toBeEnabled());
      await act(() => user.click(signButton));

      await waitFor(() => expect(executeOperations).toHaveBeenCalledTimes(1));
      expect(getSecretKey).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ type: "mnemonic" }),
        "ThisIsAPassword"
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
