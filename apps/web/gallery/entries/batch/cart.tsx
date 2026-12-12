import { type NFT, type Operation, type Token } from "@maroni/core";
import { batchTemplatesActions, queryKeys } from "@maroni/state";
import { MAINNET, mockContractAddress } from "@maroni/tezos";

import { BatchCart } from "../../../src/components/BatchCart/BatchCart";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet, queue, sendTez, strangerAddress } from "../../fixtures";

/** Two transfers from the main account: one to someone else, one to the wallet's savings. */
export const queueMainTransfers = async (fixture: GalleryFixture) => {
  const { main, savings } = await addFixtureWallet(fixture);
  queue(fixture, main, [sendTez(1, await strangerAddress()), sendTez(2, savings.address)]);
  return { main, savings };
};

/**
 * Three templates on mainnet: a short one, one with a long name and many transfers, as a
 * payroll kept for a year looks, and one an older Maroni saved with a contract call in it,
 * which the batch refuses to load.
 */
export const saveTemplates = async (fixture: GalleryFixture) => {
  const stranger = await strangerAddress();
  const templates: { id: string; name: string; operations: Operation[] }[] = [
    { id: "rent", name: "Rent", operations: [sendTez(850, stranger)] },
    {
      id: "payroll",
      name: "Monthly payroll for the contractors of the Wiśniewska-Kowalczyk renovation",
      operations: Array.from({ length: 12 }, (_, index) => sendTez(1_250 + index, stranger)),
    },
    {
      id: "mint",
      name: "Mint and pay",
      operations: [
        {
          type: "contract_call",
          contract: mockContractAddress(1),
          amount: "0",
          entrypoint: "mint",
          args: { prim: "Unit" },
        },
        sendTez(5, stranger),
      ],
    },
  ];
  for (const { id, name, operations } of templates) {
    fixture.store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { id, name, createdAt: "2026-12-01T09:00:00.000Z", operations },
        network: MAINNET,
      })
    );
  }
};

const TOKEN_CONTRACT = mockContractAddress(0);
const usdt: Token = {
  type: "fa2",
  contract: TOKEN_CONTRACT.pkh,
  tokenId: "0",
  metadata: { decimals: "6", symbol: "USDt", name: "Tether USD" },
};
const sunset: NFT = {
  id: 1,
  type: "nft",
  contract: TOKEN_CONTRACT.pkh,
  tokenId: "9",
  metadata: { name: "Sunset over the lagoon" },
  displayUri: "",
  totalSupply: "10",
};

/** A transfer of tez, one of a token, one of an NFT and a delegation: only transfers edit. */
const queueTransfersAndTokens = async (fixture: GalleryFixture) => {
  const { main, savings } = await addFixtureWallet(fixture);
  fixture.queryClient.setQueryData(queryKeys.tokens(MAINNET), {
    [TOKEN_CONTRACT.pkh]: { "0": usdt, "9": sunset },
  });
  const sender = main.address;
  const stranger = await strangerAddress();
  const token = (tokenId: string, amount: string): Operation => ({
    type: "fa2",
    sender,
    recipient: savings.address,
    contract: TOKEN_CONTRACT,
    tokenId,
    amount,
  });
  queue(fixture, main, [
    sendTez(1.5, stranger),
    token("0", "25000000"),
    token("9", "2"),
    { type: "delegation", sender, recipient: { type: "implicit", pkh: stranger.pkh } },
  ]);
};

export default defineEntry({
  opens: "drawer",
  cataloged: true,
  states: {
    empty: {
      texts: ["Your batch is empty", "Queued on Mainnet", "No templates on Mainnet yet"],
      setup: addFixtureWallet,
      render: () => <BatchCart />,
    },
    "one-account": {
      texts: ["Main account", "2 operations", "Check"],
      setup: queueMainTransfers,
      render: () => <BatchCart />,
    },
    "several-accounts": {
      texts: ["Main account", "Savings", "3 operations"],
      setup: async fixture => {
        const { main, savings } = await queueMainTransfers(fixture);
        queue(fixture, main, [sendTez(0.5, savings.address)]);
        queue(fixture, savings, [
          sendTez(10, main.address),
          sendTez(0.25, await strangerAddress()),
        ]);
      },
      render: () => <BatchCart />,
    },
    "transfers-and-tokens": {
      texts: ["Send 25.000000 USDt to Savings", "Edit operation 3", "Delegate to"],
      setup: queueTransfersAndTokens,
      render: () => <BatchCart />,
    },
    templates: {
      texts: ["Templates", "Rent", "12 operations"],
      setup: async fixture => {
        await queueMainTransfers(fixture);
        await saveTemplates(fixture);
      },
      render: () => <BatchCart />,
    },
    "empty-with-templates": {
      texts: ["Your batch is empty", "Rent", "Load template Rent"],
      setup: async fixture => {
        await addFixtureWallet(fixture);
        await saveTemplates(fixture);
      },
      render: () => <BatchCart />,
    },
  },
});
