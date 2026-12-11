import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import {
  estimate,
  executeOperations,
  makeAccountOperations,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockTezOperation,
} from "@maroni/core";
import { type MaroniStore, addTestAccounts, batchesActions, makeStore } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET } from "@maroni/tezos";

import { BatchPage } from "./BatchPage";
import { act, fireEvent, render, screen, userEvent } from "../../mocks/testUtils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  estimate: vi.fn(),
  executeOperations: vi.fn(),
}));

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(1), mockMnemonicAccount(2), mockMnemonicAccount(3)]);
  vi.mocked(estimate).mockResolvedValueOnce({
    type: "implicit",
    operations: [],
    sender: mockMnemonicAccount(1),
    signer: mockMnemonicAccount(2),
    network: MAINNET,
    estimates: [executeParams()],
  });

  vi.mocked(executeOperations).mockResolvedValue({ opHash: "foo" } as BatchWalletOperation);
});

describe("<BatchPage />", () => {
  it("shows empty batch message by default", () => {
    render(<BatchPage />, { store });

    expect(screen.getByTestId("empty-state-message")).toBeInTheDocument();
    expect(screen.getByText("No batches to show")).toBeVisible();
    expect(screen.getByText("There are no batch transactions to show...")).toBeVisible();
  });

  it("describes the batch file columns without an external link", () => {
    render(<BatchPage />, { store });

    expect(
      screen.getByText(
        "Each CSV row is recipient, amount for tez, or recipient, amount, token contract, optional token ID for a token, with amounts in whole units."
      )
    ).toBeVisible();
    expect(screen.queryByText("See file specs")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("hides empty batch message when batches are present", () => {
    store.dispatch(
      batchesActions.add({
        network: MAINNET,
        operations: makeAccountOperations(mockImplicitAccount(1), mockImplicitAccount(1), [
          mockTezOperation(0),
          mockTezOperation(0),
        ]),
      })
    );

    render(<BatchPage />, { store });

    expect(screen.queryByTestId("empty-state-message")).not.toBeInTheDocument();
  });

  describe("pending", () => {
    it("shows 0 when no batches exist", () => {
      render(<BatchPage />, { store });

      expect(screen.getByText(/0 pending/i)).toBeInTheDocument();
    });

    it("shows the number of different pending batches", () => {
      store.dispatch(
        batchesActions.add({
          network: MAINNET,
          operations: makeAccountOperations(mockImplicitAccount(1), mockImplicitAccount(1), [
            mockTezOperation(0),
            mockTezOperation(0),
          ]),
        })
      );
      render(<BatchPage />, { store });

      expect(screen.getByText(/1 pending/i)).toBeInTheDocument();
      act(() => {
        store.dispatch(
          batchesActions.add({
            network: MAINNET,
            operations: makeAccountOperations(mockImplicitAccount(2), mockImplicitAccount(2), [
              mockTezOperation(0),
              mockTezOperation(0),
            ]),
          })
        );
      });
      expect(screen.getByText(/2 pending/i)).toBeInTheDocument();
    });
  });

  it("renders all the batches", () => {
    store.dispatch(
      batchesActions.add({
        network: MAINNET,
        operations: makeAccountOperations(mockImplicitAccount(1), mockImplicitAccount(1), [
          mockTezOperation(0),
          mockTezOperation(0),
        ]),
      })
    );
    store.dispatch(
      batchesActions.add({
        network: MAINNET,
        operations: makeAccountOperations(mockImplicitAccount(2), mockImplicitAccount(2), [
          mockTezOperation(0),
          mockTezOperation(0),
        ]),
      })
    );

    render(<BatchPage />, { store });

    expect(screen.getAllByTestId(/batch-table/i)).toHaveLength(2);
  });

  describe("action buttons", () => {
    const operations = makeAccountOperations(mockImplicitAccount(2), mockImplicitAccount(2), [
      mockTezOperation(0),
      mockTezOperation(0),
    ]);

    beforeEach(() => {
      store.dispatch(
        batchesActions.add({
          network: MAINNET,
          operations,
        })
      );
    });

    test("delete batch", () => {
      render(<BatchPage />, { store });

      const deleteButton = screen.getByTestId("remove-batch");
      fireEvent.click(deleteButton);
      expect(screen.getByText(/Are you sure/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Delete Batch" }));
      expect(screen.queryByTestId(/batch-table/i)).not.toBeInTheDocument();
    });

    test("submit batch", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockResolvedValueOnce({
        ...operations,
        network: MAINNET,
        estimates: [executeParams()],
      });

      render(<BatchPage />, { store });

      await act(() => user.click(screen.getByRole("button", { name: "Submit Batch" })));

      expect(vi.mocked(estimate)).toHaveBeenCalledWith(operations, MAINNET);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByLabelText("Password")).toBeInTheDocument();
    });
  });
});
