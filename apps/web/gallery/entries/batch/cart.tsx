import { BatchCart } from "../../../src/components/BatchCart/BatchCart";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet, queue, sendTez, strangerAddress } from "../../fixtures";

/** Two transfers from the main account: one to someone else, one to the wallet's savings. */
export const queueMainTransfers = async (fixture: GalleryFixture) => {
  const { main, savings } = await addFixtureWallet(fixture);
  queue(fixture, main, [sendTez(1, await strangerAddress()), sendTez(2, savings.address)]);
  return { main, savings };
};

export default defineEntry({
  opens: "drawer",
  cataloged: true,
  states: {
    empty: {
      texts: ["Your batch is empty", "Queued on Mainnet"],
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
  },
});
