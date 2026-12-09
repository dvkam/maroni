import { Box, Button } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type ImplicitAccount, type SocialAccount } from "@maroni/core";
import { useImplicitAccounts } from "@maroni/state";

import { ShieldAlertIcon, ShieldCheckIcon } from "./icons";
import styles from "./SocialKeyBackup.module.css";
import { SocialKeyBackupModal } from "./SocialKeyBackupModal";
import { useBackupColors } from "./useBackupColors";

export const isKeyBackedUp = (account: ImplicitAccount) =>
  account.type === "social" && typeof account.backedUpAt === "string";

export const needsKeyBackup = (account: ImplicitAccount): account is SocialAccount =>
  account.type === "social" && !isKeyBackedUp(account);

/**
 * Modals keep the account object they were opened with. This returns the stored version so
 * that a backup made in a later modal shows up when the user comes back.
 */
export const useLatestAccount = <T extends ImplicitAccount>(account: T): T => {
  const accounts = useImplicitAccounts();
  const latest = accounts.find(item => item.address.pkh === account.address.pkh);
  return latest?.type === account.type ? (latest as T) : account;
};

export const useOpenKeyBackup = () => {
  const { openWith } = useDynamicModalContext();
  return (account: SocialAccount) => openWith(<SocialKeyBackupModal account={account} />);
};

/** The quiet reminder shown under a social account that has no key backup yet. */
export const BackUpKeyLine = ({ account }: { account: SocialAccount }) => {
  const colors = useBackupColors();
  const openKeyBackup = useOpenKeyBackup();

  return (
    <Button
      className={`${styles["amberLine"]} ${styles["focusRing"]}`}
      alignSelf="flex-start"
      gap="6px"
      minHeight="44px"
      marginTop="-8px"
      marginLeft="66px"
      padding="0 8px"
      color={colors.amberIcon}
      fontSize="13px"
      fontWeight="600"
      borderRadius="12px"
      aria-label={`Back up secret key for ${account.label}`}
      data-maroni-control={`Back up secret key for ${account.label}`}
      onClick={event => {
        event.stopPropagation();
        return openKeyBackup(account);
      }}
      variant="unstyled"
    >
      <ShieldAlertIcon size={15} />
      Back up secret key
    </Button>
  );
};

/** Small green shield next to the name of a social account whose key is backed up. */
export const KeyBackedUpBadge = () => {
  const colors = useBackupColors();

  return (
    <Box
      as="span"
      display="inline-flex"
      color={colors.greenIcon}
      aria-label="Key backed up"
      role="img"
    >
      <ShieldCheckIcon size={15} />
    </Box>
  );
};
