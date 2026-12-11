import { createPersonConfirmationGate, useDynamicModalContext } from "@maroni/components";
import { useEffect, useRef } from "react";

import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Asks the question through the app's confirmation gate, which loads the dialog and opens it in
// the app's modal, as a sensitive command does before it runs. No command of the app is
// sensitive yet, so the command and its summary are examples in the words such a command would
// write from its input.
const Question = ({ commandId, summary }: { commandId: string; summary: string }) => {
  const { openWith } = useDynamicModalContext();
  const isAsked = useRef(false);
  useEffect(() => {
    if (!isAsked.current) {
      isAsked.current = true;
      void createPersonConfirmationGate(() => openWith)({ commandId, summary });
    }
  }, [commandId, openWith, summary]);
  return null;
};

const question = (commandId: string, summary: string) => ({
  texts: ["Allow this request?", commandId],
  setup: addFixtureWallet,
  render: () => <Question commandId={commandId} summary={summary} />,
});

export default defineEntry({
  opens: "page",
  cataloged: true,
  states: {
    "send-form": question(
      "send.open",
      "Open the send form from Main account:\n12.5 tez to Savings"
    ),
    lock: question("wallet.lock", "Lock Maroni in this tab."),
  },
});
