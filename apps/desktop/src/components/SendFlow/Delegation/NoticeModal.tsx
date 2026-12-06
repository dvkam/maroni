import { type Account } from "@maroni/core";
import { useGetAccountDelegate } from "@maroni/state";

import { ChangeDelegateNoticeModal } from "./ChangeDelegateNoticeModal";
import { NewDelegateNoticeModal } from "./NewDelegateNoticeModal";

export const NoticeModal = ({ account }: { account: Account }) => {
  const delegate = useGetAccountDelegate()(account.address.pkh);

  if (delegate) {
    return <ChangeDelegateNoticeModal account={account} delegate={delegate} />;
  }
  return <NewDelegateNoticeModal account={account} />;
};
