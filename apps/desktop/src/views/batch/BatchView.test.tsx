import { type MaroniUi, installMaroniUi } from "@maroni/components";
import {
  type AccountOperations,
  type Operation,
  type TezTransfer,
  type dryRunBatchWithLocator,
  estimate,
  makeAccountOperations,
  mockMnemonicAccount,
  mockMultisigAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  batchesActions,
  describeOperationExamples,
  makeStore,
  useBatches,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, type Network, formatPkh, mockImplicitAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { type OperationContentsAndResult } from "@taquito/rpc";
import { TezosOperationError } from "@taquito/taquito";

import { BatchView } from "./BatchView";
import { act, render, screen, userEvent, waitFor, within } from "../../mocks/testUtils";

// The page's check runs the real dry-run with this estimate, so each test sees every request the
// check would send to the node.
vi.mock("@maroni/core", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@maroni/core");
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the module's own export
  const dryRun = actual["dryRunBatchWithLocator"] as typeof dryRunBatchWithLocator;
  const estimateFn = vi.fn();
  return {
    ...actual,
    estimate: estimateFn,
    dryRunBatchWithLocator: async (operations: AccountOperations, network: Network) =>
      dryRun(operations, network, { estimateFn }),
  };
});

const account = mockMnemonicAccount(0);
const stranger = mockImplicitAddress(5);

const tez = (amount: number): TezTransfer => ({
  type: "tez",
  amount: String(amount * 1_000_000),
  recipient: stranger,
});

const sendTez = (amount: number) => `Send ${amount}.000000 XTZ to ${formatPkh(stranger.pkh)}`;

const queue = (store: MaroniStore, operations: Operation[]) =>
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(account, account, operations),
      network: MAINNET,
    })
  );

const queued = (store: MaroniStore) =>
  store
    .getState()
    .batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === account.address.pkh);

// The views as the page lists them, so a change to the store reaches them.
const Batches = () => (
  <>
    {useBatches().map(batch => (
      <BatchView key={batch.sender.address.pkh} operations={batch} />
    ))}
  </>
);

const rows = () => screen.getAllByTestId("operation");
const rowTexts = () =>
  rows().map(row => within(row).getByTestId("operation-description").textContent);
const button = (name: string) => screen.getByRole("button", { name });

// How the node answers a batch whose third item cannot be paid for: the items before it are
// undone and the ones after it are not run.
const thirdFailsResults: unknown = ["backtracked", "backtracked", "failed"].map(status => ({
  metadata: { operation_result: { status } },
}));
const thirdFails = () =>
  new TezosOperationError(
    [{ kind: "temporary", id: "proto.alpha.contract.balance_too_low" }],
    "The batch was rejected",
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only the statuses are read
    thirdFailsResults as OperationContentsAndResult[]
  );

const estimated = (store: MaroniStore, fees: number[]) => ({
  ...queued(store)!,
  network: MAINNET,
  estimates: fees.map(fee => executeParams({ fee })),
});

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
});

describe("<BatchView />", () => {
  describe("rows", () => {
    it("says what every kind of operation does, in the same words as the web cart", () => {
      const examples = describeOperationExamples(account.address);
      queue(
        store,
        examples.map(example => example.operation)
      );

      render(<Batches />, { store });

      expect(rowTexts()).toEqual(examples.map(example => example.text));
    });

    it("describes an operation it does not know instead of failing", () => {
      // A stored batch written by another version of Maroni may hold a kind this one lacks.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an operation from the future
      const unknown = { type: "smart_rollup_add_messages" } as unknown as Operation;
      queue(store, [tez(1), unknown]);

      render(<Batches />, { store });

      expect(rowTexts()).toEqual([sendTez(1), "An operation Maroni cannot describe"]);
    });

    it("keeps each row's element across re-renders and moves", async () => {
      const user = userEvent.setup();
      queue(store, [tez(1), tez(2), tez(3)]);
      const { rerender } = render(<Batches />, { store });
      const [first, second, third] = rows();

      rerender(<Batches />);
      act(() => {
        // An unrelated change to the store renders the rows again.
        addTestAccount(store, mockMnemonicAccount(1));
      });
      expect(rows()).toEqual([first, second, third]);

      await user.click(button("Move operation 3 up"));

      expect(rows()).toEqual([first, third, second]);
    });

    it("moves a row with the keyboard and keeps focus on it", async () => {
      const user = userEvent.setup();
      queue(store, [tez(1), tez(2), tez(3)]);
      render(<Batches />, { store });

      act(() => button("Move operation 3 up").focus());
      await user.keyboard("{Enter}");

      expect(rowTexts()).toEqual([sendTez(1), sendTez(3), sendTez(2)]);
      expect(queued(store)?.operations).toEqual([tez(1), tez(3), tez(2)]);
      expect(button("Move operation 2 up")).toHaveFocus();

      // At the top it cannot move up any more, so focus stays in the row on the other move.
      await user.keyboard("{Enter}");
      expect(rowTexts()).toEqual([sendTez(3), sendTez(1), sendTez(2)]);
      expect(button("Move operation 1 up")).toBeDisabled();
      expect(button("Move operation 1 down")).toHaveFocus();

      await user.keyboard("{Enter}");
      expect(rowTexts()).toEqual([sendTez(1), sendTez(3), sendTez(2)]);
      expect(button("Move operation 2 down")).toHaveFocus();

      // At the bottom it cannot move down any more.
      await user.keyboard("{Enter}");
      expect(rowTexts()).toEqual([sendTez(1), sendTez(2), sendTez(3)]);
      expect(button("Move operation 3 down")).toBeDisabled();
      expect(button("Move operation 3 up")).toHaveFocus();
    });

    it("puts a copy right after a row", async () => {
      const user = userEvent.setup();
      queue(store, [tez(1), tez(2)]);
      render(<Batches />, { store });

      await user.click(button("Duplicate operation 1"));

      expect(rowTexts()).toEqual([sendTez(1), sendTez(1), sendTez(2)]);
      expect(queued(store)?.operations).toHaveLength(3);
      expect(button("Duplicate operation 1")).toHaveFocus();
      expect(screen.getByTestId("operation-count")).toHaveTextContent("3 operations");
    });

    it("removes a row and moves focus to the row that takes its place", async () => {
      const user = userEvent.setup();
      queue(store, [tez(1), tez(2), tez(3)]);
      render(<Batches />, { store });

      await user.click(button("Remove operation 2"));
      expect(rowTexts()).toEqual([sendTez(1), sendTez(3)]);
      expect(button("Remove operation 2")).toHaveFocus();

      // After the last row, the one before it.
      await user.click(button("Remove operation 2"));
      expect(rowTexts()).toEqual([sendTez(1)]);
      expect(button("Remove operation 1")).toHaveFocus();
    });

    it("clears the account's batch only after it is confirmed", async () => {
      const user = userEvent.setup();
      queue(store, [tez(1), tez(2), tez(3)]);
      render(<Batches />, { store });

      await user.click(button("Clear batch"));

      const confirmation = await screen.findByRole("dialog");
      expect(
        within(confirmation).getByText(
          `Remove all 3 operations that ${account.label} has queued? This cannot be undone.`
        )
      ).toBeVisible();
      expect(queued(store)?.operations).toHaveLength(3);

      await user.click(within(confirmation).getByRole("button", { name: "Clear batch" }));

      expect(queued(store)).toBeUndefined();
    });

    it("says that a multisig sends its batch as one proposal", () => {
      const multisig = mockMultisigAccount(0);
      store.dispatch(
        batchesActions.add({
          operations: makeAccountOperations(multisig, account, [tez(1)]),
          network: MAINNET,
        })
      );

      render(<Batches />, { store });

      expect(
        screen.getByText(`Sent to the multisig as one proposal, signed by ${account.label}.`)
      ).toBeVisible();
      expect(button("Propose Batch")).toBeEnabled();
    });
  });

  describe("Check", () => {
    beforeEach(() => {
      queue(store, [tez(1), tez(2), tez(3)]);
    });

    it("says that the batch would go through, with its total fee", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockResolvedValue(estimated(store, [100, 200, 300]));
      render(<Batches />, { store });

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The batch would go through"));
      expect(status).toHaveTextContent("Total fee: 0.000600 XTZ");
      expect(estimate).toHaveBeenCalledExactlyOnceWith(queued(store), MAINNET);
      expect(screen.queryByText("Would fail")).not.toBeInTheDocument();

      // A changed batch has not been checked.
      await user.click(button("Move operation 3 up"));
      expect(status).toBeEmptyDOMElement();
    });

    it("marks the row that fails and gives the node's reason", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(thirdFails());
      render(<Batches />, { store });

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("Operation 3 would fail"));
      // The sentence a single send gives for it, then the node's words, quieter.
      expect(
        within(status).getByText(
          "This account doesn't have enough tez for this amount and the fees."
        )
      ).toBeVisible();
      const detail = within(status).getByTestId("check-detail");
      expect(detail).toHaveTextContent("proto.alpha.contract.balance_too_low");
      expect(detail).toHaveStyle({
        color: "var(--maroni-color-text-secondary)",
        fontSize: "13px",
      });
      expect(status).not.toHaveTextContent("Rejected by chain");
      expect(status).not.toHaveTextContent("Details:");
      expect(rows().map(row => row.hasAttribute("data-failing"))).toEqual([false, false, true]);
      expect(within(rows()[2]!).getByText("Would fail")).toBeVisible();
      expect(estimate).toHaveBeenCalledTimes(1);
    });

    it("blames no row when the node cannot be reached", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(
        Object.assign(new Error("Service Unavailable"), { status: 503, url: MAINNET.rpcUrl })
      );
      render(<Batches />, { store });

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The check failed"));
      expect(
        within(status).getByText("The network couldn't handle the request. Try again in a moment.")
      ).toBeVisible();
      expect(within(status).getByTestId("check-detail")).toHaveTextContent(
        `HTTP 503 from ${MAINNET.rpcUrl}: Service Unavailable`
      );
      expect(status).not.toHaveTextContent("HTTP request failed for");
      expect(status).toHaveTextContent("This is not caused by one operation.");
      expect(screen.queryByText("Would fail")).not.toBeInTheDocument();
      expect(rows().some(row => row.hasAttribute("data-failing"))).toBe(false);
      expect(estimate).toHaveBeenCalledTimes(1);
    });

    it("gives only the sentence when the reason has no detail", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(new CustomError("This batch cannot be checked now."));
      render(<Batches />, { store });

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The check failed"));
      expect(within(status).getByText("This batch cannot be checked now.")).toBeVisible();
      expect(within(status).queryByTestId("check-detail")).not.toBeInTheDocument();
    });

    it("gives the sentence once when the detail says the same", async () => {
      const user = userEvent.setup();
      const sentence =
        "Something went wrong. Please try again. Contact support if the issue persists.";
      vi.mocked(estimate).mockRejectedValue(new Error(sentence));
      render(<Batches />, { store });

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The check failed"));
      expect(within(status).getAllByText(sentence)).toHaveLength(1);
      expect(within(status).queryByTestId("check-detail")).not.toBeInTheDocument();
    });
  });

  describe("Sign", () => {
    beforeEach(() => {
      queue(store, [tez(1), tez(2), tez(3)]);
    });

    it("opens the sign page for the estimated batch", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockResolvedValue(estimated(store, [100, 200, 300]));
      render(<Batches />, { store });

      await user.click(button("Submit Batch"));

      const signPage = await screen.findByRole("dialog");
      expect(within(signPage).getByTestId("sign-network")).toHaveTextContent("Network:Mainnet");
      expect(within(signPage).getByTestId("transaction-length")).toHaveTextContent("3");
      expect(within(signPage).getByLabelText("Password")).toBeInTheDocument();
      expect(estimate).toHaveBeenCalledExactlyOnceWith(queued(store), MAINNET);
    });

    it("stays on the page and says why when the batch would fail", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(thirdFails());
      render(<Batches />, { store });

      await user.click(button("Submit Batch"));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Operation 3 would fail")
      );
      expect(rows()[2]).toHaveAttribute("data-failing");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(estimate).toHaveBeenCalledTimes(1);
    });
  });

  describe("machine interface", () => {
    const getApi = (): MaroniUi => {
      installMaroniUi(window);
      return (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
    };
    // The test page also holds the app's notification area, which is not part of the batch.
    const controls = () =>
      getApi()
        .list()
        .filter(({ label }) => label !== "Notifications")
        .map(({ label, role, enabled }) => ({ label, role, enabled }));

    it("lists every control of the batch, and a moved row keeps its handles", async () => {
      const user = userEvent.setup();
      queue(store, [tez(1), tez(2)]);
      render(<Batches />, { store });

      expect(controls()).toEqual([
        { label: "Clear batch", role: "button", enabled: true },
        { label: "Edit operation 1", role: "button", enabled: true },
        { label: "Move operation 1 up", role: "button", enabled: false },
        { label: "Move operation 1 down", role: "button", enabled: true },
        { label: "Duplicate operation 1", role: "button", enabled: true },
        { label: "Remove operation 1", role: "button", enabled: true },
        { label: "Edit operation 2", role: "button", enabled: true },
        { label: "Move operation 2 up", role: "button", enabled: true },
        { label: "Move operation 2 down", role: "button", enabled: false },
        { label: "Duplicate operation 2", role: "button", enabled: true },
        { label: "Remove operation 2", role: "button", enabled: true },
        { label: "Save as template", role: "button", enabled: true },
        { label: "Check", role: "button", enabled: true },
        { label: "Submit Batch", role: "button", enabled: true },
      ]);
      const idOf = (label: string) =>
        getApi()
          .list()
          .find(control => control.label === label)!.id;
      const duplicateSecond = idOf("Duplicate operation 2");

      await user.click(button("Move operation 2 up"));

      // The moved row is the same element, so it keeps its handle under its new label.
      expect(idOf("Duplicate operation 1")).toBe(duplicateSecond);
    });
  });
});
