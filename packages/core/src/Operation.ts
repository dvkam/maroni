import { type MichelsonV1Expression, type TransactionOperationParameter } from "@taquito/rpc";
import { type Address, type ContractAddress, type ImplicitAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

export type TezTransfer = {
  type: "tez";
  recipient: Address;
  amount: string; // TODO: enforce mutez format here
};

export type FA2Transfer = {
  type: "fa2";
  sender: Address;
  recipient: Address;
  contract: ContractAddress;
  tokenId: string;
  amount: string;
};

export type FA12Transfer = Omit<FA2Transfer, "type" | "tokenId"> & {
  type: "fa1.2";
  tokenId: "0";
};

export type TokenTransfer = FA12Transfer | FA2Transfer;

export type Delegation = {
  type: "delegation";
  sender: Address;
  recipient: ImplicitAddress;
};

export type Undelegation = {
  type: "undelegation";
  sender: Address;
};

export type ContractOrigination = {
  type: "contract_origination";
  sender: Address;
  code: MichelsonV1Expression[];
  storage: unknown;
};

export type ContractCall = {
  type: "contract_call";
  contract: Address;
  amount: string;
  entrypoint: string;
  args: MichelsonV1Expression;
};

export type Stake = {
  type: "stake";
  sender: Address;
  amount: string;
};

export type Unstake = {
  type: "unstake";
  sender: Address;
  amount: string;
};

export type FinalizeUnstake = {
  type: "finalize_unstake";
  sender: Address;
};

export type Operation =
  | TezTransfer
  | FA12Transfer
  | FA2Transfer
  | Delegation
  | Undelegation
  | ContractOrigination
  | ContractCall
  | Stake
  | Unstake
  | FinalizeUnstake;

export type ApproveOrExecute = "approve" | "execute";

export const FA2_TRANSFER_ARG_TYPES: MichelsonV1Expression = {
  args: [
    {
      args: [
        {
          annots: ["%from_"],
          prim: "address",
        },
        {
          annots: ["%txs"],
          args: [
            {
              args: [
                {
                  annots: ["%to_"],
                  prim: "address",
                },
                {
                  args: [
                    {
                      annots: ["%token_id"],
                      prim: "nat",
                    },
                    {
                      annots: ["%amount"],
                      prim: "nat",
                    },
                  ],
                  prim: "pair",
                },
              ],
              prim: "pair",
            },
          ],
          prim: "list",
        },
      ],
      prim: "pair",
    },
  ],
  prim: "list",
};

export const FA12_TRANSFER_ARG_TYPES: MichelsonV1Expression = {
  args: [
    {
      annots: [":from"],
      prim: "address",
    },
    {
      args: [
        {
          annots: [":to"],
          prim: "address",
        },
        {
          annots: [":value"],
          prim: "nat",
        },
      ],
      prim: "pair",
    },
  ],
  prim: "pair",
};

export const makeFA12TransactionParameter = ({
  sender,
  recipient,
  amount,
}: FA12Transfer): TransactionOperationParameter => ({
  entrypoint: "transfer",
  value: {
    prim: "Pair",
    args: [
      {
        string: sender.pkh,
      },
      {
        prim: "Pair",
        args: [
          {
            string: recipient.pkh,
          },
          {
            int: amount,
          },
        ],
      },
    ],
  },
});
export const makeFA2TransactionParameter = ({
  sender,
  recipient,
  tokenId,
  amount,
}: FA2Transfer): TransactionOperationParameter => ({
  entrypoint: "transfer",
  value: [
    {
      prim: "Pair",
      args: [
        {
          string: sender.pkh,
        },
        [
          {
            prim: "Pair",
            args: [
              {
                string: recipient.pkh,
              },
              {
                prim: "Pair",
                args: [
                  {
                    int: tokenId,
                  },
                  {
                    int: amount,
                  },
                ],
              },
            ],
          },
        ],
      ],
    },
  ],
});

export type OperationDestination = "incoming" | "outgoing" | "unrelated";

export const operationSign = (destination: OperationDestination) => {
  switch (destination) {
    case "incoming":
      return "+";
    case "outgoing":
      return "-";
    case "unrelated":
      return "";
    default: {
      const exhaustive: never = destination;
      throw new CustomError(`Unsupported operation destination: ${String(exhaustive)}`);
    }
  }
};
