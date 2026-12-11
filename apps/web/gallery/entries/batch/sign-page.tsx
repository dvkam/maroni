import { useBatches } from "@maroni/state";
import { type Estimation, MAINNET } from "@maroni/tezos";

import { queueMainTransfers } from "./cart";
import { SignPage } from "../../../src/components/SendFlow/Batch/SignPage";
import { defineEntry } from "../../entry";

// What the node's estimate gives a transfer between two implicit accounts, as the flow suite's
// node answers make Taquito compute it.
const TRANSFER_ESTIMATE: Estimation = { fee: 369, gasLimit: 201, storageLimit: 0 };

// The first batch in the cart as the cart's Sign hands it to the page once the dry run passed.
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
        estimates: batch.operations.map(() => TRANSFER_ESTIMATE),
      }}
    />
  );
};

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    "two-transfers": {
      texts: ["Send 1.000000 XTZ to", "Password"],
      setup: queueMainTransfers,
      render: () => <BatchSignPage />,
    },
  },
});
