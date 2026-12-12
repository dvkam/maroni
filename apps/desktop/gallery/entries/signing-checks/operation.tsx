import { BeaconMessageType, NetworkType } from "@ecadlabs/beacon-wallet";
import { type Operation, makeAccountOperations } from "@maroni/core";
import { useImplicitAccounts } from "@maroni/state";
import { type Address, type Estimation, MAINNET, mockContractAddress } from "@maroni/tezos";

import { BeaconSignPage } from "../../../src/components/SendFlow/Beacon/BeaconSignPage";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet, sendTez, strangerAddress } from "../../fixtures";

// What the node's estimate gives one operation, as the flow suite's node answers make Taquito
// compute it.
const ESTIMATE: Estimation = { fee: 369, gasLimit: 201, storageLimit: 0 };

// A token contract of the fixtures, and an address the wallet does not know, set by the setup.
const TOKEN_CONTRACT = mockContractAddress(0);
let stranger: Address | undefined;

const setup = async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  stranger = await strangerAddress();
};

type To = { main: Address; savings: Address; stranger: Address };

// A Beacon request from the main account, as the app opens it once the fee has been estimated.
// The page runs its check, and the node's simulation, as it opens.
const OperationRequest = ({ operation }: { operation: (to: To) => Operation }) => {
  const [main, savings] = useImplicitAccounts();
  if (main === undefined || savings === undefined || stranger === undefined) {
    return null;
  }
  return (
    <BeaconSignPage
      message={{
        id: "gallery-request",
        type: BeaconMessageType.OperationRequest,
        version: "2",
        senderId: "gallery-sender",
        appMetadata: { name: "Objkt", senderId: "gallery-sender" },
        network: { type: NetworkType.MAINNET },
        sourceAddress: main.address.pkh,
        operationDetails: [],
      }}
      operation={{
        ...makeAccountOperations(main, main, [
          operation({ main: main.address, savings: savings.address, stranger }),
        ]),
        network: MAINNET,
        estimates: [ESTIMATE],
      }}
    />
  );
};

const state = (texts: string[], operation: (to: To) => Operation) => ({
  texts,
  setup,
  render: () => <OperationRequest operation={operation} />,
});

// FA1.2 `approve`: lets the spender spend up to 1,000 of the smallest units.
const approve = (spender: Address): Operation => ({
  type: "contract_call",
  contract: TOKEN_CONTRACT,
  amount: "0",
  entrypoint: "approve",
  args: { prim: "Pair", args: [{ string: spender.pkh }, { int: "1000" }] },
});

// FA2 `update_operators`: makes the operator able to move token 0 of the owner.
const addOperator = (owner: Address, operator: Address): Operation => ({
  type: "contract_call",
  contract: TOKEN_CONTRACT,
  amount: "0",
  entrypoint: "update_operators",
  args: [
    {
      prim: "Left",
      args: [
        {
          prim: "Pair",
          args: [
            { string: owner.pkh },
            { prim: "Pair", args: [{ string: operator.pkh }, { int: "0" }] },
          ],
        },
      ],
    },
  ],
});

// FA2 `transfer` of 5 units of token 0 from one address to another: what a dApp that pays out
// asks the receiver to sign, so the check shows what the receiver gets.
const transferTokens = (from: Address, to: Address): Operation => ({
  type: "contract_call",
  contract: TOKEN_CONTRACT,
  amount: "0",
  entrypoint: "transfer",
  args: [
    {
      prim: "Pair",
      args: [
        { string: from.pkh },
        [
          {
            prim: "Pair",
            args: [{ string: to.pkh }, { prim: "Pair", args: [{ int: "0" }, { int: "5" }] }],
          },
        ],
      ],
    },
  ],
});

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    clear: state(["No problems found", "You send"], ({ savings }) => sendTez(12.5, savings)),
    // A recipient the wallet does not know is shown as its whole address.
    "to-a-stranger": state(["No problems found", "You send"], ({ stranger: to }) =>
      sendTez(12.5, to)
    ),
    "receive-tokens": state(["You receive"], ({ main, stranger: from }) =>
      transferTokens(from, main)
    ),
    warned: state(
      ["Check this before you sign", "Caution: Lets another address spend your tokens"],
      ({ stranger: spender }) => approve(spender)
    ),
    gated: state(
      [
        "Signing this is not recommended",
        "High risk: Gives another address control of your tokens",
      ],
      ({ main, stranger: operator }) => addOperator(main, operator)
    ),
  },
});
