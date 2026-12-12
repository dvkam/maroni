import {
  ASSET_SEARCH_MODAL_OPTIONS,
  useDynamicDrawerContext,
  useDynamicModalContext,
} from "@maroni/components";
import { useContext, useLayoutEffect } from "react";

import { WalletDialogsContext } from "./CommandBus";
import { AccountInfoModal } from "../components/AccountSelectorModal/AccountInfoModal";
import { loadAssetSearchDialog } from "../components/AssetSearch/useOpenAssetSearch";
import { BATCH_CART_DRAWER_ID } from "../components/BatchCart/drawerId";
import { SECURITY_DRAWER_ID, SecurityMenu } from "../components/Menu/SecurityMenu/SecurityMenu";
import { FormPage as SendTezFormPage } from "../components/SendFlow/Tez/FormPage";

/**
 * Hands the unlocked wallet's dialogs to the commands that open them while the caller is
 * mounted: the dialogs of the Receive and Send buttons of the account card, the asset search,
 * the batch cart, the export of the Activity screen and the Security page of the menu. Those that
 * their buttons download on first use are downloaded from here the same way.
 */
export const useCommandWalletDialogs = () => {
  const setWalletDialogs = useContext(WalletDialogsContext);
  const { openWith } = useDynamicModalContext();
  const { openWith: openDrawer } = useDynamicDrawerContext();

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
      loadAssetSearch: async () => {
        const AssetSearchDialog = await loadAssetSearchDialog();
        return async query =>
          openWith(<AssetSearchDialog initialQuery={query} />, ASSET_SEARCH_MODAL_OPTIONS);
      },
      loadBatchCart: async () => {
        const { BatchCart } = await import("../components/BatchCart/BatchCart");
        return async () => openDrawer(<BatchCart />, { modalId: BATCH_CART_DRAWER_ID });
      },
      loadActivityExport: async () => {
        const { ExportActivityModal } =
          await import("../components/ExportActivity/ExportActivityModal");
        return async account =>
          openWith(<ExportActivityModal accounts={[account]} />, { modalId: "export-activity" });
      },
      openSecurity: async () => openDrawer(<SecurityMenu />, { modalId: SECURITY_DRAWER_ID }),
    });
    return () => setWalletDialogs(null);
  }, [setWalletDialogs, openWith, openDrawer]);
};
