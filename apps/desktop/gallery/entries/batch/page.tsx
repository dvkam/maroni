import {
  type MnemonicAccount,
  type Operation,
  makeAccountOperations,
  mockMultisigAccount,
} from "@maroni/core";
import {
  addTestAccount,
  batchTemplatesActions,
  batchesActions,
  describeOperationExamples,
} from "@maroni/state";
import { MAINNET, mockContractAddress } from "@maroni/tezos";
import { useEffect, useRef } from "react";

import { BatchPage } from "../../../src/views/batch/BatchPage";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet, sendTez, strangerAddress } from "../../fixtures";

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

/** Queues operations of an account in the batch of mainnet, signed by `signer`. */
const queue = (
  { store }: GalleryFixture,
  sender: Parameters<typeof makeAccountOperations>[0],
  signer: MnemonicAccount,
  operations: Operation[]
) => {
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(sender, signer, operations),
      network: MAINNET,
    })
  );
};

/** `count` transfers of 1, 2, 3, … tez from the main account to someone else. */
export const queueTransfers = (count: number) => async (fixture: GalleryFixture) => {
  const { main } = await addFixtureWallet(fixture);
  const stranger = await strangerAddress();
  queue(
    fixture,
    main,
    main,
    Array.from({ length: count }, (_, index) => sendTez(index + 1, stranger))
  );
  return { main };
};

const page = () => <BatchPage />;

// The side menu says how many operations are queued: none, one, a few and more than 99.
const counted = (count: number) => ({
  texts: ["Batch", `Batch, ${count === 1 ? "1 operation" : `${count} operations`}`],
  setup: queueTransfers(count),
  render: page,
});

// A contract call with a long entrypoint, as a dApp can ask for.
const longEntrypointCall: Operation = {
  type: "contract_call",
  contract: mockContractAddress(1),
  amount: "0",
  entrypoint: "update_operators_and_settle_all_pending_marketplace_royalties",
  args: { prim: "Unit" },
};

/** Presses the page's Check once it is on the screen, as a person does, and only once. */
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
  opens: "page",
  path: "/batch",
  cataloged: true,
  states: {
    empty: {
      texts: ["Your batch is empty", "Batch, empty"],
      setup: addFixtureWallet,
      render: page,
    },
    "three-transfers": {
      texts: ["3 operations", "Send 3.000000 XTZ to"],
      setup: queueTransfers(3),
      render: page,
    },
    "every-kind": {
      texts: ["Main account", "11 operations"],
      setup: async fixture => {
        const { main } = await addFixtureWallet(fixture);
        queue(
          fixture,
          main,
          main,
          describeOperationExamples(main.address).map(({ operation }) => operation)
        );
      },
      render: page,
    },
    "multisig-proposal": {
      texts: ["Sent to the multisig as one proposal, signed by Main account"],
      setup: async fixture => {
        const { main } = await addFixtureWallet(fixture);
        const multisig = mockMultisigAccount(0, [main.address]);
        addTestAccount(fixture.store, multisig, fixture.queryClient);
        queue(fixture, multisig, main, [sendTez(5, await strangerAddress())]);
      },
      render: page,
    },
    // A failed check whose reason has no technical detail: the sentence alone. A proposal cannot
    // hold a contract call, which the check finds before it asks the node, so it needs no network.
    // The failed check with the node's detail under it needs the node's answer, so
    // batch-page.spec.ts captures it.
    "check-failed-without-detail": {
      texts: ["Operation 2 would fail", "contract_call is not supported yet"],
      setup: async fixture => {
        const { main } = await addFixtureWallet(fixture);
        const multisig = mockMultisigAccount(0, [main.address]);
        addTestAccount(fixture.store, multisig, fixture.queryClient);
        queue(fixture, multisig, main, [sendTez(5, await strangerAddress()), longEntrypointCall]);
      },
      render: () => (
        <>
          <BatchPage />
          <PressCheck />
        </>
      ),
    },
    "two-accounts": {
      texts: ["Main account", "Savings"],
      setup: async fixture => {
        const { main } = await queueTransfers(3)(fixture);
        const savings = fixture.store
          .getState()
          .accounts.items.find(account => account.label === "Savings");
        if (savings?.type === "mnemonic") {
          queue(fixture, savings, savings, [sendTez(10, main.address)]);
        }
      },
      render: page,
    },
    "worst-case": {
      texts: ["30 operations"],
      setup: async fixture => {
        const { main } = await addFixtureWallet(
          fixture,
          "Household savings for the renovation of the old farmhouse in Wiśniewska-Kowalczyk"
        );
        const stranger = await strangerAddress();
        queue(fixture, main, main, [
          longEntrypointCall,
          ...Array.from({ length: 29 }, (_, index) => sendTez(1_234_567 + index, stranger)),
        ]);
      },
      render: page,
    },
    templates: {
      texts: ["Templates", "Rent", "12 operations", "3 operations"],
      setup: async fixture => {
        await queueTransfers(3)(fixture);
        await saveTemplates(fixture);
      },
      render: page,
    },
    "empty-with-templates": {
      texts: ["Your batch is empty", "Rent", "Load template Rent"],
      setup: async fixture => {
        await addFixtureWallet(fixture);
        await saveTemplates(fixture);
      },
      render: page,
    },
    "count-1": counted(1),
    "count-4": counted(4),
    "count-120": counted(120),
  },
});
