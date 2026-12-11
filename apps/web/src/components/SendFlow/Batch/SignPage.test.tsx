import { Modal } from "@maroni/components/ui";
import { WrongPasswordError } from "@maroni/crypto";
import {
  type EstimatedAccountOperations,
  type TezTransfer,
  executeOperations,
  makeAccountOperations,
  mockMnemonicAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  batchesActions,
  makeStore,
  networksActions,
  useGetSecretKey,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, SHADOWNET, makeToolkit, mockImplicitAddress } from "@maroni/tezos";
import { TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";

import { SignPage } from "./SignPage";
import { act, render, screen, userEvent, waitFor } from "../../../testUtils";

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

const PASSWORD = "ThisIsAPassword";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const recipient = mockImplicitAddress(5);

const transfers: TezTransfer[] = [
  { type: "tez", amount: "1000000", recipient },
  { type: "tez", amount: "2000000", recipient },
];

const estimated: EstimatedAccountOperations = {
  ...makeAccountOperations(account, account, transfers),
  network: MAINNET,
  estimates: [executeParams({ fee: 300 }), executeParams({ fee: 400 })],
};

const queuedOn = (store: MaroniStore, pkh: string) =>
  store.getState().batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === pkh);

const confirm = async (password: string) => {
  const user = userEvent.setup();
  await act(() => user.type(screen.getByLabelText("Password"), password));
  const signButton = screen.getByRole("button", { name: "Confirm transaction" });
  await waitFor(() => expect(signButton).toBeEnabled());
  await act(() => user.click(signButton));
};

describe("<SignPage /> of a batch", () => {
  const toolkit = new TezosToolkit(MAINNET.rpcUrl);
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, account);
    addTestAccount(store, otherAccount);
    // The batch the page was opened for, and another account's, which signing leaves alone.
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(account, account, transfers),
        network: MAINNET,
      })
    );
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(otherAccount, otherAccount, [transfers[0]!]),
        network: MAINNET,
      })
    );
    vi.mocked(useGetSecretKey).mockImplementation(
      () => async (_account, password) =>
        password === PASSWORD ? "secretKey" : Promise.reject(new WrongPasswordError(null, 0))
    );
    vi.mocked(makeToolkit).mockResolvedValue(toolkit);
    render(
      <Modal isOpen={true} onClose={() => {}}>
        <SignPage operations={estimated} />
      </Modal>,
      { store }
    );
  });

  it("shows what is signed, in order, with the total fee and the network", () => {
    expect(screen.getByTestId("sign-network")).toHaveTextContent("Network:Mainnet");
    expect(screen.getByText("2 operations, in this order")).toBeVisible();
    expect(screen.getByTestId("fee")).toHaveTextContent("0.000700 XTZ");
    expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual([
      `Send 1.000000 XTZ to ${recipient.pkh}`,
      `Send 2.000000 XTZ to ${recipient.pkh}`,
    ]);
  });

  it("signs both operations as one, on the network they were estimated on, and clears the batch", async () => {
    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
    // Another network is selected while the page is open.
    await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));

    await confirm(PASSWORD);

    await waitFor(() => expect(queuedOn(store, account.address.pkh)).toBeUndefined());
    expect(executeOperations).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        network: MAINNET,
        operations: transfers,
        estimates: estimated.estimates,
      }),
      toolkit
    );
    expect(makeToolkit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "mnemonic", network: MAINNET, account })
    );
    expect(queuedOn(store, otherAccount.address.pkh)?.operations).toHaveLength(1);
    expect(await screen.findByText("Operation submitted")).toBeVisible();
  });

  it("refuses a wrong password at the field and keeps the batch", async () => {
    await confirm("not the password");

    const field = screen.getByLabelText("Password");
    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription("Wrong password.");
    expect(executeOperations).not.toHaveBeenCalled();
    expect(queuedOn(store, account.address.pkh)?.operations).toEqual(transfers);
  });

  it("keeps the batch when the network does not take it", async () => {
    vi.mocked(executeOperations).mockRejectedValue(new Error("Rejected"));

    await confirm(PASSWORD);

    await waitFor(() => expect(executeOperations).toHaveBeenCalledTimes(1));
    expect(queuedOn(store, account.address.pkh)?.operations).toEqual(transfers);
    expect(screen.queryByText("Operation submitted")).not.toBeInTheDocument();
  });
});
