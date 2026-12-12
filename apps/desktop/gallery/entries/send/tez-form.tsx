import { useImplicitAccounts } from "@maroni/state";

import { FormPage } from "../../../src/components/SendFlow/Tez/FormPage";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The form of the main account with the savings account chosen as the recipient, which shows as
// the selected address of the To field.
const ToSavings = () => {
  const [main, savings] = useImplicitAccounts();
  if (main === undefined || savings === undefined) {
    return null;
  }
  return (
    <FormPage
      form={{ sender: main.address.pkh, recipient: savings.address.pkh, prettyAmount: "12.5" }}
      sender={main}
    />
  );
};

// The tez form as the top bar's Send opens it, before anything is typed: Preview and Insert Into
// Batch wait for a recipient and an amount.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    empty: {
      texts: ["Preview", "Insert Into Batch"],
      setup: addFixtureWallet,
      render: () => <FormPage />,
    },
    "to-savings": {
      texts: ["Preview", "Savings"],
      setup: addFixtureWallet,
      render: () => <ToSavings />,
    },
  },
});
