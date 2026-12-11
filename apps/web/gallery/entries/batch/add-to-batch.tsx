import { useImplicitAccounts } from "@maroni/state";

import { FormPage } from "../../../src/components/SendFlow/Tez/FormPage";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The tez send form, where "Add to batch" sits next to the button that opens the sign page.
// Filled in, it sends 12.5 tez from the main account to the wallet's savings.
const SendTezForm = ({ filled }: { filled: boolean }) => {
  const [main, savings] = useImplicitAccounts();
  if (main === undefined || savings === undefined) {
    return null;
  }
  return (
    <FormPage
      sender={main}
      {...(filled
        ? {
            form: {
              sender: main.address.pkh,
              recipient: savings.address.pkh,
              prettyAmount: "12.5",
            },
          }
        : {})}
    />
  );
};

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    empty: {
      texts: ["Add to batch"],
      setup: addFixtureWallet,
      render: () => <SendTezForm filled={false} />,
    },
    filled: {
      texts: ["Add to batch", "Savings"],
      setup: addFixtureWallet,
      render: () => <SendTezForm filled />,
    },
  },
});
