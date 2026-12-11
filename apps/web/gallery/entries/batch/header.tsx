import { Flex } from "@maroni/components/ui";

import { queueMainTransfers } from "./cart";
import { Actions } from "../../../src/components/Header/Actions";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The header's buttons, at the right edge as in the app's header: the batch cart with its count
// and the menu.
const HeaderActions = () => (
  <Flex justifyContent="flex-end" padding={{ base: "16px", md: "24px 40px" }}>
    <Actions />
  </Flex>
);

export default defineEntry({
  opens: "page",
  cataloged: true,
  states: {
    empty: {
      texts: ["Batch, empty", "Open menu"],
      setup: addFixtureWallet,
      render: () => <HeaderActions />,
    },
    "two-queued": {
      texts: ["Batch, 2 operations"],
      setup: queueMainTransfers,
      render: () => <HeaderActions />,
    },
  },
});
