import {
  type AssetSearchDialogProps,
  AssetSearchPalette,
  useDynamicDrawerContext,
  useDynamicModalContext,
} from "@maroni/components";
import { useCurrentAccount } from "@maroni/state";

import { TokenIcon } from "../../assets/icons";
import { NFTDrawer } from "../../views/NFTs/NFTDrawer";
import { FormPage as SendTokensFormPage } from "../SendFlow/Token/FormPage";

/**
 * The asset search of the web app. Like its token and NFT lists, it shows the current account's
 * assets, and a chosen one does what its row does there: a token opens the send form, an NFT its
 * drawer.
 */
export const AssetSearchDialog = ({ initialQuery }: AssetSearchDialogProps) => {
  const currentAccount = useCurrentAccount()!;
  const { openWith: openModal } = useDynamicModalContext();
  const { openWith: openDrawer } = useDynamicDrawerContext();

  return (
    <AssetSearchPalette
      accountPkh={currentAccount.address.pkh}
      initialQuery={initialQuery}
      onChoose={({ asset }) => {
        if (asset.type === "nft") {
          void openDrawer(<NFTDrawer nft={asset} />);
        } else {
          void openModal(<SendTokensFormPage sender={currentAccount} token={asset} />);
        }
      }}
      renderTokenIcon={contract => <TokenIcon width="36px" height="36px" contract={contract} />}
    />
  );
};
