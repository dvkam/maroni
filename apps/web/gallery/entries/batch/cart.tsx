import {
  type NFT,
  type Operation,
  type Token,
  makeAccountOperations,
  mockMultisigAccount,
} from "@maroni/core";
import { addTestAccount, batchTemplatesActions, batchesActions, queryKeys } from "@maroni/state";
import { MAINNET, mockContractAddress } from "@maroni/tezos";
import { useEffect, useRef } from "react";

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

/**
 * A proposal of the main account's multisig whose second item is a contract call, which a
 * proposal cannot hold: the check finds that before it asks the node, so it fails without any
 * network, and its reason is one sentence with no technical detail.
 */
const queueProposalWithContractCall = async (fixture: GalleryFixture) => {
  const { main } = await addFixtureWallet(fixture);
  const multisig = mockMultisigAccount(0, [main.address]);
  addTestAccount(fixture.store, multisig, fixture.queryClient);
  fixture.store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(multisig, main, [
        sendTez(5, await strangerAddress()),
        {
          type: "contract_call",
          contract: mockContractAddress(1),
          amount: "0",
          entrypoint: "mint",
          args: { prim: "Unit" },
        },
      ]),
      network: MAINNET,
    })
  );
};

/** Presses the cart's Check once it is on the screen, as a person does, and only once. */
const PressCheck = () => {
  const isPressed = useRef(false);
  useEffect(() => {
    let frame = 0;
    const press = (triesLeft: number) => {
      const check = [...document.querySelectorAll("button")].find(
        button => button.textContent === "Check"
      );
      if (check === undefined) {
        frame = triesLeft > 0 ? requestAnimationFrame(() => press(triesLeft - 1)) : 0;
      } else if (!isPressed.current) {
        isPressed.current = true;
        check.click();
      }
    };
    press(120);
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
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
    // A failed check whose reason has no technical detail: the sentence alone. The failed check
    // with the node's detail under it needs the node's answer, so batch-cart.spec.ts captures it.
    "check-failed-without-detail": {
      texts: ["Operation 2 would fail", "contract_call is not supported yet"],
      setup: queueProposalWithContractCall,
      render: () => (
        <>
          <BatchCart />
          <PressCheck />
        </>
      ),
    },
  },
});
