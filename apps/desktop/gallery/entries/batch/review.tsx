import {
  type EstimatedAccountOperations,
  makeAccountOperations,
  mockMultisigAccount,
} from "@maroni/core";
import { type TokensMap, addTestAccount, queryKeys } from "@maroni/state";
import { MAINNET, mockContractAddress } from "@maroni/tezos";

import { SignPage } from "../../../src/components/SendFlow/Batch/SignPage";
import { type GalleryState, defineEntry } from "../../entry";
import { addFixtureWallet, sendTez, strangerAddress } from "../../fixtures";

let prepared: EstimatedAccountOperations | undefined;

const review = (count: number, proposal = false): GalleryState => ({
  texts: [proposal ? "Propose Batch" : "Submit Batch", "Send 1.000000 XTZ to"],
  setup: async fixture => {
    const { main, savings } = await addFixtureWallet(fixture);
    const sender = proposal ? mockMultisigAccount(0, [main.address, savings.address]) : main;
    if (sender.type === "multisig") {
      addTestAccount(fixture.store, sender, fixture.queryClient);
    }
    const recipient = await strangerAddress();
    prepared = {
      ...makeAccountOperations(
        sender,
        main,
        Array.from({ length: count }, (_, index) => sendTez(index + 1, recipient))
      ),
      network: MAINNET,
      estimates: [{ fee: 369, gasLimit: 201, storageLimit: 0 }],
    };
  },
  render: () => (prepared === undefined ? <></> : <SignPage initialOperations={prepared} />),
});

const preciseTokens: GalleryState = {
  texts: ["Submit Batch", "1.234567890123456789 EXACT"],
  setup: async fixture => {
    const { main } = await addFixtureWallet(fixture);
    const recipient = await strangerAddress();
    const contract = mockContractAddress(3);
    fixture.queryClient.setQueryData<TokensMap>(queryKeys.tokens(MAINNET), {
      [contract.pkh]: {
        "0": {
          type: "fa2",
          contract: contract.pkh,
          tokenId: "0",
          metadata: { symbol: "EXACT", decimals: "18" },
        },
        "1": {
          type: "fa2",
          contract: contract.pkh,
          tokenId: "1",
          metadata: { symbol: "TINY", decimals: "30" },
        },
      },
    });
    prepared = {
      ...makeAccountOperations(main, main, [
        {
          type: "fa2",
          sender: main.address,
          recipient,
          contract,
          tokenId: "0",
          amount: "1234567890123456789",
        },
        { type: "fa2", sender: main.address, recipient, contract, tokenId: "1", amount: "1" },
      ]),
      network: MAINNET,
      estimates: [{ fee: 369, gasLimit: 201, storageLimit: 0 }],
    };
  },
  render: () => (prepared === undefined ? <></> : <SignPage initialOperations={prepared} />),
};

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    transfers: review(3),
    "long-batch": review(30),
    proposal: review(3, true),
    "precise-tokens": preciseTokens,
  },
});
