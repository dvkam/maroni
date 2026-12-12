import { type Operation, makeAccountOperations } from "@maroni/core";
import { useImplicitAccounts } from "@maroni/state";
import { type Address, type Estimation, MAINNET, mockContractAddress } from "@maroni/tezos";

import { SingleSignPage } from "../../../src/components/SendFlow/common/RequestSignPage";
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

type Request = {
  via: "beacon" | "walletconnect";
  verifiedOrigin?: string;
  // The operation the dApp asks for, from the main account to the savings account or a stranger.
  operation: (to: { savings: Address; stranger: Address; main: Address }) => Operation;
};

// A dApp's request from the main account, as Beacon and WalletConnect open it once the fee has
// been estimated. The page runs its check, and the node's simulation, as it opens.
const OperationRequest = ({ request }: { request: Request }) => {
  const [main, savings] = useImplicitAccounts();
  if (main === undefined || savings === undefined || stranger === undefined) {
    return null;
  }
  const operation = request.operation({
    main: main.address,
    savings: savings.address,
    stranger,
  });
  return (
    <SingleSignPage
      headerProps={{
        network: MAINNET,
        appName: "Objkt",
        ...(request.via === "beacon"
          ? { requestId: { sdkType: "beacon", id: "gallery-request" } }
          : {
              requestId: { sdkType: "walletconnect", id: 1, topic: "gallery-topic" },
              validationStatus: "VALID",
              isScam: false,
              verifiedOrigin: request.verifiedOrigin,
            }),
      }}
      operation={{
        ...makeAccountOperations(main, main, [operation]),
        network: MAINNET,
        estimates: [ESTIMATE],
      }}
    />
  );
};

const state = (texts: string[], request: Request) => ({
  texts,
  setup,
  render: () => <OperationRequest request={request} />,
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
    clear: state(["No problems found", "You send"], {
      via: "beacon",
      operation: ({ savings }) => sendTez(12.5, savings),
    }),
    // A recipient the wallet does not know is shown as its whole address.
    "to-a-stranger": state(["No problems found", "You send"], {
      via: "beacon",
      operation: ({ stranger: to }) => sendTez(12.5, to),
    }),
    "receive-tokens": state(["You receive"], {
      via: "beacon",
      operation: ({ main, stranger: from }) => transferTokens(from, main),
    }),
    warned: state(
      ["Check this before you sign", "Caution: Lets another address spend your tokens"],
      {
        via: "beacon",
        operation: ({ stranger: spender }) => approve(spender),
      }
    ),
    gated: state(
      [
        "Signing this is not recommended",
        "High risk: Gives another address control of your tokens",
      ],
      {
        via: "beacon",
        operation: ({ main, stranger: operator }) => addOperator(main, operator),
      }
    ),
    "gated-verified-site": state(["High risk: The site's address may imitate another one"], {
      via: "walletconnect",
      // "objkt.com" with a Cyrillic "о".
      verifiedOrigin: "https://оbjkt.com",
      operation: ({ savings }) => sendTez(12.5, savings),
    }),
  },
});
