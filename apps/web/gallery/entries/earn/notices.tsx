import { type ImplicitAccount } from "@maroni/core";
import { useCurrentAccount } from "@maroni/state";
import { type ReactElement } from "react";

import { ChangeDelegateNoticeModal } from "../../../src/components/SendFlow/Delegation/ChangeDelegateNoticeModal";
import { NewDelegateNoticeModal } from "../../../src/components/SendFlow/Delegation/NewDelegateNoticeModal";
import { NoticeModal as StakeNoticeModal } from "../../../src/components/SendFlow/Stake/NoticeModal";
import { NoticeModal as UnstakeNoticeModal } from "../../../src/components/SendFlow/Unstake/NoticeModal";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The notices the Earn view opens before each staking and delegation form, for the fixture
// wallet's main account.
const ForMainAccount = ({ notice }: { notice: (account: ImplicitAccount) => ReactElement }) => {
  const account = useCurrentAccount();
  return account === undefined ? null : notice(account);
};

// A baker the account already delegates to, as TzKT names it.
const baker = { address: "tz1aRoaRhSpRYvFdyvgWLL6TGyRoGF51wDjM", alias: "Everstake" };

export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    delegate: {
      texts: ["Continue"],
      setup: addFixtureWallet,
      render: () => (
        <ForMainAccount notice={account => <NewDelegateNoticeModal account={account} />} />
      ),
    },
    "change-delegate": {
      texts: ["Important notice", "I understand"],
      setup: addFixtureWallet,
      render: () => (
        <ForMainAccount
          notice={account => <ChangeDelegateNoticeModal account={account} delegate={baker} />}
        />
      ),
    },
    stake: {
      texts: ["I understand and accept the risks.", "Continue"],
      setup: addFixtureWallet,
      render: () => <ForMainAccount notice={account => <StakeNoticeModal account={account} />} />,
    },
    unstake: {
      texts: ["Important notice", "I understand"],
      setup: addFixtureWallet,
      render: () => <ForMainAccount notice={account => <UnstakeNoticeModal account={account} />} />,
    },
  },
});
