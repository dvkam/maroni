import { useDynamicModalContext } from "@maroni/components";
import { useContext, useLayoutEffect } from "react";

import { WalletDialogsContext } from "./CommandBus";
import { AccountInfoModal } from "../components/AccountSelectorModal/AccountInfoModal";
import { FormPage as SendTezFormPage } from "../components/SendFlow/Tez/FormPage";

/**
 * Hands the unlocked wallet's dialogs to `receive.open` and `send.open` while the caller is
 * mounted. These are the dialogs the Receive and Send buttons of the account card open.
 */
export const useCommandWalletDialogs = () => {
  const setWalletDialogs = useContext(WalletDialogsContext);
  const { openWith } = useDynamicModalContext();

  useLayoutEffect(() => {
    setWalletDialogs({
      openReceive: async account =>
        openWith(<AccountInfoModal account={account} />, { modalId: "receive" }),
      openSend: async (account, { recipient, prettyAmount }) =>
        openWith(
          <SendTezFormPage
            form={{ sender: account.address.pkh, recipient, prettyAmount }}
            sender={account}
          />,
          { modalId: "send" }
        ),
    });
    return () => setWalletDialogs(null);
  }, [setWalletDialogs, openWith]);
};
