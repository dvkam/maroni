import {
  type Operation,
  type Token,
  makeAccountOperations,
  mockMultisigAccount,
} from "@maroni/core";
import {
  type TokensMap,
  addTestAccount,
  batchesActions,
  queryKeys,
  useBatches,
} from "@maroni/state";
import { type Estimation, MAINNET, mockContractAddress } from "@maroni/tezos";

import { queueMainTransfers } from "./cart";
import { SignPage } from "../../../src/components/SendFlow/Batch/SignPage";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet, queue, sendTez, strangerAddress } from "../../fixtures";

// What the node's estimate gives a transfer between two implicit accounts, as the flow suite's
// node answers make Taquito compute it.
const TRANSFER_ESTIMATE: Estimation = { fee: 369, gasLimit: 201, storageLimit: 0 };

// The first batch in the cart as the cart's Sign hands it to the page once the dry run passed.
// A proposal is one operation, the call to the multisig, so it has one estimate.
const BatchSignPage = () => {
  const [batch] = useBatches();
  if (batch === undefined) {
    return null;
  }
  return (
    <SignPage
      operations={{
        ...batch,
        network: MAINNET,
        estimates:
          batch.type === "proposal"
            ? [TRANSFER_ESTIMATE]
            : batch.operations.map(() => TRANSFER_ESTIMATE),
      }}
    />
  );
};

/** Three transfers of 1, 2 and 3 tez proposed from the main account's multisig. */
const queueProposal = async (fixture: GalleryFixture) => {
  const { main } = await addFixtureWallet(fixture);
  const multisig = mockMultisigAccount(0, [main.address]);
  addTestAccount(fixture.store, multisig, fixture.queryClient);
  const stranger = await strangerAddress();
  fixture.store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(multisig, main, [
        sendTez(1, stranger),
        sendTez(2, stranger),
        sendTez(3, stranger),
      ]),
      network: MAINNET,
    })
  );
};

const TOKEN_CONTRACT = mockContractAddress(3);
const token = (tokenId: string, decimals: string, symbol: string): Token => ({
  type: "fa2",
  contract: TOKEN_CONTRACT.pkh,
  tokenId,
  metadata: { symbol, decimals },
});

/** Token transfers at 0, 6 and 18 decimals, and one of a token the wallet knows nothing about. */
const queuePreciseTokens = async (fixture: GalleryFixture) => {
  const { main } = await addFixtureWallet(fixture);
  fixture.queryClient.setQueryData<TokensMap>(queryKeys.tokens(MAINNET), {
    [TOKEN_CONTRACT.pkh]: {
      "0": token("0", "0", "WHOLE"),
      "1": token("1", "6", "SIX"),
      "2": token("2", "18", "EXACT"),
    },
  });
  const stranger = await strangerAddress();
  const send = (tokenId: string, amount: string): Operation => ({
    type: "fa2",
    sender: main.address,
    recipient: stranger,
    contract: TOKEN_CONTRACT,
    tokenId,
    amount,
  });
  queue(fixture, main, [
    send("0", "1234567"),
    send("1", "1234567"),
    send("2", "1234567890123456789"),
    send("7", "1234567890123456789"),
  ]);
};

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    "two-transfers": {
      texts: ["2 operations, in this order", "Send 1.000000 XTZ to", "Password"],
      setup: queueMainTransfers,
      render: () => <BatchSignPage />,
    },
    proposal: {
      texts: ["3 operations, in execution order", "Signed by", "Send 3.000000 XTZ to"],
      setup: queueProposal,
      render: () => <BatchSignPage />,
    },
    "precise-tokens": {
      texts: ["1.234567890123456789 EXACT", "1234567890123456789 smallest units of token 7"],
      setup: queuePreciseTokens,
      render: () => <BatchSignPage />,
    },
  },
});
