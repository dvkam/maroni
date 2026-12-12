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
import { type MaroniStore, addTestAccount, batchesActions, makeStore } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import {
  MAINNET,
  type Network,
  formatPkh,
  mockContractAddress,
  mockImplicitAddress,
} from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { type OperationContentsAndResult } from "@taquito/rpc";
import { TezosOperationError } from "@taquito/taquito";

import { BatchCart } from "./BatchCart";
import {
  act,
  dynamicDrawerContextMock,
  dynamicModalContextMock,
  renderInDrawer,
  screen,
  userEvent,
  waitFor,
  within,
} from "../../testUtils";

// The cart's check runs the real dry-run with this estimate, so each test sees every request the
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
const otherAccount = mockMnemonicAccount(1);
const stranger = mockImplicitAddress(5);

const tez = (amount: number): TezTransfer => ({
  type: "tez",
  amount: String(amount * 1_000_000),
  recipient: stranger,
});

const queue = (store: MaroniStore, operations: Operation[], sender = account) =>
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(sender, sender, operations),
      network: MAINNET,
    })
  );

const queued = (store: MaroniStore, sender = account) =>
  store
    .getState()
    .batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === sender.address.pkh);

const descriptions = (rows: HTMLElement[]) =>
  rows.map(row => within(row).getByTestId("batch-row-description").textContent);

const rowTexts = () => descriptions(screen.getAllByTestId("batch-row"));

const sendTez = (amount: number) => `Send ${amount}.000000 XTZ to ${formatPkh(stranger.pkh)}`;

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

describe("<BatchCart />", () => {
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, account);
    addTestAccount(store, otherAccount);
  });

  it("says how to add something when nothing is queued", async () => {
    await renderInDrawer(<BatchCart />, store);

    expect(screen.getByText("Your batch is empty")).toBeVisible();
    expect(
      screen.getByText(
        "In a send form, choose Add to batch, or import a file or a template below. What you add here is signed in one go."
      )
    ).toBeVisible();
    expect(screen.getByText(/^Queued on Mainnet\./)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign" })).not.toBeInTheDocument();
  });

  it("groups the operations by account and says what each one does", async () => {
    const contract = mockContractAddress(0);
    const sender = account.address;
    queue(store, [
      { type: "tez", amount: "1500000", recipient: otherAccount.address },
      { type: "fa2", sender, recipient: stranger, contract, tokenId: "7", amount: "3" },
      { type: "fa1.2", sender, recipient: stranger, contract, tokenId: "0", amount: "4" },
      { type: "delegation", sender, recipient: stranger },
      { type: "undelegation", sender },
      { type: "stake", sender, amount: "2000000" },
      { type: "unstake", sender, amount: "1000000" },
      { type: "finalize_unstake", sender },
      { type: "contract_call", contract, amount: "0", entrypoint: "mint", args: { int: "1" } },
      { type: "contract_origination", sender, code: [], storage: { int: "0" } },
    ]);
    queue(store, [tez(2)], otherAccount);

    await renderInDrawer(<BatchCart />, store);

    const first = within(screen.getByRole("region", { name: account.label }));
    expect(first.getByText(formatPkh(account.address.pkh))).toBeVisible();
    expect(first.getByText("· 10 operations")).toBeVisible();
    expect(descriptions(first.getAllByTestId("batch-row"))).toEqual([
      `Send 1.500000 XTZ to ${otherAccount.label}`,
      `Send 3 of token 7 at ${formatPkh(contract.pkh)} to ${formatPkh(stranger.pkh)}`,
      `Send 4 of token 0 at ${formatPkh(contract.pkh)} to ${formatPkh(stranger.pkh)}`,
      `Delegate to ${formatPkh(stranger.pkh)}`,
      "End delegation",
      "Stake 2.000000 XTZ",
      "Unstake 1.000000 XTZ",
      "Finalize unstaked tez",
      `Call mint on ${formatPkh(contract.pkh)}`,
      "Create a contract",
    ]);
    const second = within(screen.getByRole("region", { name: otherAccount.label }));
    expect(descriptions(second.getAllByTestId("batch-row"))).toEqual([sendTez(2)]);
  });

  it("says that a multisig sends its batch as one proposal", async () => {
    const multisig = mockMultisigAccount(0);
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(multisig, account, [tez(1)]),
        network: MAINNET,
      })
    );

    await renderInDrawer(<BatchCart />, store);

    expect(
      screen.getByText(`Sent to the multisig as one proposal, signed by ${account.label}.`)
    ).toBeVisible();
  });

  describe("rows", () => {
    beforeEach(() => {
      queue(store, [tez(1), tez(2), tez(3)]);
    });

    it("moves a row with the keyboard and keeps focus on it", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<BatchCart />, store);
      const moved = screen.getAllByTestId("batch-row")[2];

      act(() => button("Move operation 3 up").focus());
      await user.keyboard("{Enter}");

      expect(rowTexts()).toEqual([sendTez(1), sendTez(3), sendTez(2)]);
      expect(queued(store)?.operations).toEqual([tez(1), tez(3), tez(2)]);
      // The same row, now second, with focus on the same button.
      expect(screen.getAllByTestId("batch-row")[1]).toBe(moved);
      expect(button("Move operation 2 up")).toHaveFocus();

      // At the top it cannot move up any more, so focus stays in the row on the other move.
      await user.keyboard("{Enter}");
      expect(rowTexts()).toEqual([sendTez(3), sendTez(1), sendTez(2)]);
      expect(button("Move operation 1 up")).toBeDisabled();
      expect(button("Move operation 1 down")).toHaveFocus();

      await user.keyboard("{Enter}");
      expect(rowTexts()).toEqual([sendTez(1), sendTez(3), sendTez(2)]);
      expect(button("Move operation 2 down")).toHaveFocus();
    });

    it("puts a copy right after a row", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Duplicate operation 1"));

      expect(rowTexts()).toEqual([sendTez(1), sendTez(1), sendTez(2), sendTez(3)]);
      expect(button("Duplicate operation 1")).toHaveFocus();
    });

    it("removes a row and moves focus to the row that takes its place", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Remove operation 2"));

      expect(rowTexts()).toEqual([sendTez(1), sendTez(3)]);
      expect(button("Remove operation 2")).toHaveFocus();
    });

    it("clears the account's batch only after it is confirmed", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Clear all"));

      const confirmation = (
        await screen.findByRole("heading", { name: "Clear batch" })
      ).closest<HTMLElement>('[role="dialog"]')!;
      expect(
        within(confirmation).getByText(
          `Remove all 3 operations that ${account.label} has queued? This cannot be undone.`
        )
      ).toBeVisible();
      expect(queued(store)?.operations).toHaveLength(3);

      await user.click(within(confirmation).getByRole("button", { name: "Clear batch" }));

      expect(queued(store)).toBeUndefined();
      await waitFor(() => expect(screen.getByText("Your batch is empty")).toBeVisible());
    });
  });

  describe("Check", () => {
    beforeEach(() => {
      queue(store, [tez(1), tez(2), tez(3)]);
    });

    it("says that the batch would go through, with its total fee", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockResolvedValue({
        ...queued(store)!,
        network: MAINNET,
        estimates: [100, 200, 300].map(fee => executeParams({ fee })),
      });
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The batch would go through"));
      expect(status).toHaveTextContent("Total fee: 0.000600 XTZ");
      expect(estimate).toHaveBeenCalledExactlyOnceWith(queued(store), MAINNET);
      expect(screen.queryByText("Would fail")).not.toBeInTheDocument();

      // A changed batch has not been checked.
      await user.click(button("Remove operation 3"));
      expect(status).toBeEmptyDOMElement();
    });

    it("marks the row that fails and gives the node's reason", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(thirdFails());
      await renderInDrawer(<BatchCart />, store);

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
        overflowWrap: "anywhere",
      });
      expect(status).not.toHaveTextContent("Rejected by chain");
      expect(status).not.toHaveTextContent("Details:");
      const rows = screen.getAllByTestId("batch-row");
      expect(rows.map(row => row.hasAttribute("data-failing"))).toEqual([false, false, true]);
      expect(within(rows[2]!).getByText("Would fail")).toBeVisible();
      expect(estimate).toHaveBeenCalledTimes(1);
    });

    it("blames no row when the node cannot be reached", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(
        Object.assign(new Error("Service Unavailable"), { status: 503, url: MAINNET.rpcUrl })
      );
      await renderInDrawer(<BatchCart />, store);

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
      expect(screen.getAllByTestId("batch-row").some(row => row.hasAttribute("data-failing"))).toBe(
        false
      );
      expect(estimate).toHaveBeenCalledTimes(1);
    });

    it("gives only the sentence when the reason has no detail", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(new CustomError("This batch cannot be checked now."));
      await renderInDrawer(<BatchCart />, store);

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
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Check"));

      const status = screen.getByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The check failed"));
      expect(within(status).getAllByText(sentence)).toHaveLength(1);
      expect(within(status).queryByTestId("check-detail")).not.toBeInTheDocument();
    });
  });

  describe("Sign", () => {
    beforeEach(() => {
      queue(store, [tez(1), tez(2)]);
    });

    it("opens the sign page for the estimated batch", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockResolvedValue({
        ...queued(store)!,
        network: MAINNET,
        estimates: [executeParams({ fee: 100 }), executeParams({ fee: 200 })],
      });
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Sign"));

      await waitFor(() => expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1));
      expect(dynamicDrawerContextMock.onClose).toHaveBeenCalledTimes(1);
      expect(await screen.findByRole("heading", { name: "Confirm Transaction" })).toBeVisible();
      expect(screen.getByTestId("sign-network")).toHaveTextContent("Network:Mainnet");
      expect(estimate).toHaveBeenCalledTimes(1);
    });

    it("stays in the cart and says why when the batch would fail", async () => {
      const user = userEvent.setup();
      vi.mocked(estimate).mockRejectedValue(thirdFails());
      queue(store, [tez(3)]);
      await renderInDrawer(<BatchCart />, store);

      await user.click(button("Sign"));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Operation 3 would fail")
      );
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
      expect(dynamicDrawerContextMock.onClose).not.toHaveBeenCalled();
    });
  });
});
