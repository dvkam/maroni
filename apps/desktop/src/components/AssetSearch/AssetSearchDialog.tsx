import { useNavigate } from "@tanstack/react-router";
import {
  type AssetSearchDialogProps,
  AssetSearchPalette,
  useDynamicModalContext,
} from "@maroni/components";
import { fullId } from "@maroni/core";
import { useGetOwnedAccountSafe } from "@maroni/state";

import { TokenIcon } from "../../assets/icons";
import { FormPage as SendTokenFormPage } from "../SendFlow/Token/FormPage";

/**
 * The asset search of the desktop app, over every account's assets as its token and NFT pages
 * show them. A chosen token opens the send form from the account that holds it, as its row's
 * Send button does. A chosen NFT opens in the drawer of the accounts page, which the NFT links
 * of the account tiles and the account drawer already open.
 */
export const AssetSearchDialog = ({ initialQuery }: AssetSearchDialogProps) => {
  const { openWith } = useDynamicModalContext();
  const getAccount = useGetOwnedAccountSafe();
  const navigate = useNavigate();

  return (
    <AssetSearchPalette
      initialQuery={initialQuery}
      onChoose={({ owner, asset }) => {
        if (asset.type === "nft") {
          void navigate({
            to: "/home/$ownerPkh/$nftId",
            params: { ownerPkh: owner, nftId: fullId(asset) },
          });
          return;
        }
        const account = getAccount(owner);
        if (account) {
          void openWith(<SendTokenFormPage sender={account} token={asset} />);
        }
      }}
      renderTokenIcon={contract => <TokenIcon width="36px" height="36px" contract={contract} />}
    />
  );
};
