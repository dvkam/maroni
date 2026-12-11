import {
  type EstimatedAccountOperations,
  mockImplicitAccount,
  mockMultisigAccount,
  transactionFixture,
} from "@maroni/core";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { type TzktCombinedOperation } from "@maroni/tzkt";

import { makeQueryClient, setAccountStatesData, setTokenBalancesData } from "./cacheHelpers";
import {
  applyOptimisticOperations,
  isOptimisticOperation,
  reconcileOptimisticOperations,
} from "./optimisticUpdates";
import { queryKeys } from "./queryKeys";
import { type AccountStatesMap, type AccountTokenBalancesMap } from "./transforms";

describe("optimisticUpdates", () => {
  const sender = mockImplicitAccount(0);
  const recipient = mockImplicitAccount(1);
  const baker = mockImplicitAddress(2);

  it("applies optimistic Tez transfer to balances and operations, and rolls back cleanly", () => {
    const queryClient = makeQueryClient();
    setAccountStatesData(queryClient, MAINNET, [
      {
        address: sender.address.pkh,
        balance: 10_000_000,
        delegate: null,
        stakedBalance: 0,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
      {
        address: recipient.address.pkh,
        balance: 2_000_000,
        delegate: null,
        stakedBalance: 0,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
    ]);
    queryClient.setQueryData(queryKeys.operations(MAINNET, [sender.address.pkh]), {
      pages: [[]],
      pageParams: [{}],
    });

    const estimatedOps: EstimatedAccountOperations = {
      type: "implicit",
      sender,
      signer: sender,
      operations: [
        {
          type: "tez",
          amount: "3000000",
          recipient: recipient.address,
        },
      ],
      network: MAINNET,
      estimates: [{ fee: 1_500, gasLimit: 1000, storageLimit: 0 }],
    };

    const rollback = applyOptimisticOperations(queryClient, MAINNET, estimatedOps, "opHash123", {
      triggerRefetch: false,
    });

    const accountStates = queryClient.getQueryData<AccountStatesMap>(
      queryKeys.accountStates(MAINNET)
    );
    expect(accountStates?.[sender.address.pkh]?.balance).toBe(6_998_500);
    expect(accountStates?.[recipient.address.pkh]?.balance).toBe(5_000_000);

    const opsData = queryClient.getQueryData<{
      pages: TzktCombinedOperation[][];
      pageParams: unknown[];
    }>(queryKeys.operations(MAINNET, [sender.address.pkh]));
    const firstOp = opsData?.pages[0]?.[0];
    expect(firstOp).toBeDefined();
    expect(firstOp && "hash" in firstOp ? firstOp.hash : undefined).toBe("opHash123");
    expect(firstOp && isOptimisticOperation(firstOp)).toBe(true);

    rollback();

    const restoredStates = queryClient.getQueryData<AccountStatesMap>(
      queryKeys.accountStates(MAINNET)
    );
    expect(restoredStates?.[sender.address.pkh]?.balance).toBe(10_000_000);
    expect(restoredStates?.[recipient.address.pkh]?.balance).toBe(2_000_000);
    const restoredOps = queryClient.getQueryData<{
      pages: TzktCombinedOperation[][];
      pageParams: unknown[];
    }>(queryKeys.operations(MAINNET, [sender.address.pkh]));
    expect(restoredOps?.pages[0]).toEqual([]);
  });

  it("applies optimistic delegation, undelegation, stake, and token transfer updates", () => {
    const queryClient = makeQueryClient();
    setAccountStatesData(queryClient, MAINNET, [
      {
        address: sender.address.pkh,
        balance: 20_000_000,
        delegate: null,
        stakedBalance: 1_000_000,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
    ]);
    setTokenBalancesData(queryClient, MAINNET, [
      {
        account: { address: sender.address.pkh },
        balance: "500",
        token: {
          id: 1,
          contract: { address: "KT1TokenContract" },
          tokenId: "0",
          standard: "fa2",
        },
        lastLevel: 100,
      },
    ]);

    const delegationOps: EstimatedAccountOperations = {
      type: "implicit",
      sender,
      signer: sender,
      operations: [
        { type: "delegation", sender: sender.address, recipient: baker },
        { type: "stake", sender: sender.address, amount: "2000000" },
        {
          type: "fa2",
          sender: sender.address,
          recipient: recipient.address,
          contract: { type: "contract", pkh: "KT1TokenContract" },
          tokenId: "0",
          amount: "125",
        },
      ],
      network: MAINNET,
      estimates: [
        { fee: 1_000, gasLimit: 1000, storageLimit: 0 },
        { fee: 1_000, gasLimit: 1000, storageLimit: 0 },
        { fee: 1_000, gasLimit: 1000, storageLimit: 0 },
      ],
    };

    applyOptimisticOperations(queryClient, MAINNET, delegationOps, "opBatch", {
      triggerRefetch: false,
    });

    const states = queryClient.getQueryData<AccountStatesMap>(queryKeys.accountStates(MAINNET));
    expect(states?.[sender.address.pkh]?.delegate).toEqual({ address: baker.pkh });
    expect(states?.[sender.address.pkh]?.balance).toBe(16_997_000);
    expect(states?.[sender.address.pkh]?.stakedBalance).toBe(3_000_000);

    const tokenBalances = queryClient.getQueryData<AccountTokenBalancesMap>(
      queryKeys.tokenBalances(MAINNET)
    );
    expect(tokenBalances?.[sender.address.pkh]?.[0]?.balance).toBe("375");

    const undelegateOps: EstimatedAccountOperations = {
      type: "implicit",
      sender,
      signer: sender,
      operations: [{ type: "undelegation", sender: sender.address }],
      network: MAINNET,
      estimates: [{ fee: 500, gasLimit: 1000, storageLimit: 0 }],
    };
    applyOptimisticOperations(queryClient, MAINNET, undelegateOps, "opUndelegate", {
      triggerRefetch: false,
    });
    const afterUndelegate = queryClient.getQueryData<AccountStatesMap>(
      queryKeys.accountStates(MAINNET)
    );
    expect(afterUndelegate?.[sender.address.pkh]?.delegate).toBeNull();
  });

  it("reconciles optimistic operations once confirmed operations with the same hash arrive", () => {
    const reconciled = reconcileOptimisticOperations([
      transactionFixture({
        id: 20,
        level: 100,
        hash: "opConfirmed",
        sender: { address: sender.address.pkh },
        target: { address: recipient.address.pkh },
        amount: 1_000_000,
      }),
      transactionFixture({
        id: -10,
        level: 100,
        hash: "opConfirmed",
        sender: { address: sender.address.pkh },
        target: { address: recipient.address.pkh },
        amount: 1_000_000,
      }),
      transactionFixture({
        id: -5,
        level: 100,
        hash: "opStillPending",
        sender: { address: sender.address.pkh },
        target: { address: recipient.address.pkh },
        amount: 1_000_000,
      }),
      transactionFixture({
        id: 19,
        level: 100,
        hash: "opOlder",
        sender: { address: sender.address.pkh },
        target: { address: recipient.address.pkh },
        amount: 1_000_000,
      }),
    ]);

    expect(reconciled.map(op => [op.id, "hash" in op ? op.hash : undefined])).toEqual([
      [-5, "opStillPending"],
      [20, "opConfirmed"],
      [19, "opOlder"],
    ]);
  });

  it("skips optimistic balance and operation updates for multisig proposals", () => {
    const queryClient = makeQueryClient();
    const multisig = mockMultisigAccount(0);

    setAccountStatesData(queryClient, MAINNET, [
      {
        address: multisig.address.pkh,
        balance: 50_000_000,
        delegate: null,
        stakedBalance: 0,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
      {
        address: recipient.address.pkh,
        balance: 5_000_000,
        delegate: null,
        stakedBalance: 0,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
    ]);
    queryClient.setQueryData(queryKeys.operations(MAINNET, [recipient.address.pkh]), {
      pages: [[]],
      pageParams: [{}],
    });

    const proposalOps: EstimatedAccountOperations = {
      type: "proposal",
      sender: multisig,
      signer: sender,
      operations: [
        {
          type: "tez",
          amount: "10000000",
          recipient: recipient.address,
        },
      ],
      network: MAINNET,
      estimates: [{ fee: 1000, gasLimit: 1000, storageLimit: 0 }],
    };

    applyOptimisticOperations(queryClient, MAINNET, proposalOps, "opProposalHash", {
      triggerRefetch: false,
    });

    const states = queryClient.getQueryData<AccountStatesMap>(queryKeys.accountStates(MAINNET));
    expect(states?.[multisig.address.pkh]?.balance).toBe(50_000_000);
    expect(states?.[recipient.address.pkh]?.balance).toBe(5_000_000);

    const recipientOps = queryClient.getQueryData<{ pages: TzktCombinedOperation[][] }>(
      queryKeys.operations(MAINNET, [recipient.address.pkh])
    );
    expect(recipientOps?.pages[0]).toHaveLength(0);
  });

  it("only inserts batch operations into filtered histories that involve that specific operation", () => {
    const queryClient = makeQueryClient();
    const tokenRecipient = mockImplicitAccount(1);
    const tezRecipient = mockImplicitAccount(2);

    queryClient.setQueryData(queryKeys.operations(MAINNET, [tokenRecipient.address.pkh]), {
      pages: [[]],
      pageParams: [{}],
    });
    queryClient.setQueryData(queryKeys.operations(MAINNET, [tezRecipient.address.pkh]), {
      pages: [[]],
      pageParams: [{}],
    });

    const batchOps: EstimatedAccountOperations = {
      type: "implicit",
      sender,
      signer: sender,
      operations: [
        {
          type: "fa2",
          amount: "10",
          sender: sender.address,
          recipient: tokenRecipient.address,
          contract: { type: "contract", pkh: "KT1TokenContract" },
          tokenId: "0",
        },
        {
          type: "tez",
          amount: "2000000",
          recipient: tezRecipient.address,
        },
      ],
      network: MAINNET,
      estimates: [
        { fee: 1000, gasLimit: 1000, storageLimit: 0 },
        { fee: 1000, gasLimit: 1000, storageLimit: 0 },
      ],
    };

    applyOptimisticOperations(queryClient, MAINNET, batchOps, "opBatchHash", {
      triggerRefetch: false,
    });

    const tokenRecipientOps = queryClient.getQueryData<{ pages: TzktCombinedOperation[][] }>(
      queryKeys.operations(MAINNET, [tokenRecipient.address.pkh])
    );
    const tezRecipientOps = queryClient.getQueryData<{ pages: TzktCombinedOperation[][] }>(
      queryKeys.operations(MAINNET, [tezRecipient.address.pkh])
    );

    expect(tokenRecipientOps?.pages[0]).toHaveLength(0);
    expect(tezRecipientOps?.pages[0]).toHaveLength(1);
  });
});
