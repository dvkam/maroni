import { type QueryClient } from "@tanstack/react-query";
import {
  contractCallFixture,
  delegationFixture,
  finalizeUnstakeFixture,
  originationFixture,
  stakeFixture,
  tokenTransferFixture,
  transactionFixture,
  unstakeFixture,
} from "@maroni/core";
import {
  type MaroniStore,
  makeQueryClient,
  makeStore,
  mergeTokenTransfersData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { OperationTile } from "./OperationTile";
import { render, screen } from "../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("<OperationTile />", () => {
  it("renders Delegation", () => {
    render(<OperationTile operation={delegationFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-delegation")).toBeVisible();
  });

  it("renders Origination", () => {
    render(<OperationTile operation={originationFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-origination")).toBeVisible();
  });

  it("renders ContractCall", () => {
    render(<OperationTile operation={contractCallFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-contract-call")).toBeVisible();
  });

  it("renders Transaction", () => {
    render(<OperationTile operation={transactionFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-transaction")).toBeVisible();
  });

  it("renders Stake", () => {
    render(<OperationTile operation={stakeFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-stake")).toBeVisible();
  });

  it("renders Unstake", () => {
    render(<OperationTile operation={unstakeFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-unstake")).toBeVisible();
  });

  it("renders FinalizeUnstake", () => {
    render(<OperationTile operation={finalizeUnstakeFixture()} />, { store, queryClient });
    expect(screen.getByTestId("operation-tile-finalize-unstake")).toBeVisible();
  });

  describe("token transfer", () => {
    const tokenTransferTransaction = contractCallFixture({
      parameter: {
        entrypoint: "transfer",
        value: {},
      },
    });

    it("renders ContractCall if token transfer info is missing", () => {
      render(<OperationTile operation={tokenTransferTransaction} />, { store, queryClient });
      expect(screen.getByTestId("operation-tile-contract-call")).toBeVisible();
    });

    it("renders Transaction if token info is missing/incorrect", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      mergeTokenTransfersData(queryClient, MAINNET, [
        tokenTransferFixture({
          token: {} as unknown as NonNullable<
            NonNullable<Parameters<typeof tokenTransferFixture>[0]>["token"]
          >,
        }),
      ]);

      render(<OperationTile operation={tokenTransferTransaction} />, { store, queryClient });
      expect(screen.getByTestId("operation-tile-transaction")).toBeVisible();
    });

    it("renders TokenTransfer", () => {
      mergeTokenTransfersData(queryClient, MAINNET, [tokenTransferFixture()]);

      render(<OperationTile operation={tokenTransferTransaction} />, { store, queryClient });
      expect(screen.getByTestId("operation-tile-token-transfer")).toBeVisible();
    });

    it("renders TokenTransfer when the operation is a token transfer", () => {
      render(<OperationTile operation={tokenTransferFixture()} />, { store, queryClient });
      expect(screen.getByTestId("operation-tile-token-transfer")).toBeVisible();
    });

    it("renders nothing if token is invalid", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      render(
        <OperationTile
          operation={tokenTransferFixture({
            token: {} as unknown as NonNullable<
              NonNullable<Parameters<typeof tokenTransferFixture>[0]>["token"]
            >,
          })}
        />,
        { store, queryClient }
      );
      expect(screen.queryByTestId(/operation-tile/)).not.toBeInTheDocument();
    });
  });
});
