import { type SocialAccount, mockSocialAccount } from "@maroni/core";
import { accountsActions } from "@maroni/state";

import { SocialAccountInfo } from "../../../src/components/AccountSelectorModal/SocialAccountInfo";
import { type GalleryFixture, defineEntry } from "../../entry";

const notBackedUp: SocialAccount = mockSocialAccount(0, "Google account", "google");
const backedUp: SocialAccount = { ...notBackedUp, backedUpAt: "2026-12-01T09:30:00.000Z" };

const withAccount =
  (account: SocialAccount) =>
  ({ store }: GalleryFixture): Promise<void> => {
    store.dispatch(accountsActions.addAccount(account));
    store.dispatch(accountsActions.setCurrent(account.address.pkh));
    return Promise.resolve();
  };

// The account info of a social account, with its address to copy, before and after its secret
// key is backed up.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    "not-backed-up": {
      texts: ["Account info", "Not backed up"],
      setup: withAccount(notBackedUp),
      render: () => <SocialAccountInfo account={notBackedUp} />,
    },
    "backed-up": {
      texts: ["Account info", "Secret key backed up"],
      setup: withAccount(backedUp),
      render: () => <SocialAccountInfo account={backedUp} />,
    },
  },
});
