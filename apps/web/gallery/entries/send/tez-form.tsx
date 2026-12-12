import { useImplicitAccounts } from "@maroni/state";

import { FormPage } from "../../../src/components/SendFlow/Tez/FormPage";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The tez form of the main account, before a recipient is chosen, and with the savings account
// chosen as the recipient, which shows as the selected address of the To field.
const TezForm = ({ toSavings }: { toSavings: boolean }) => {
  const [main, savings] = useImplicitAccounts();
  if (main === undefined || savings === undefined) {
    return null;
  }
  return (
    <FormPage
      sender={main}
      {...(toSavings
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
      texts: ["Amount", "To"],
      setup: addFixtureWallet,
      render: () => <TezForm toSavings={false} />,
    },
    "to-savings": {
      texts: ["Amount", "Savings"],
      setup: addFixtureWallet,
      render: () => <TezForm toSavings />,
    },
  },
});
