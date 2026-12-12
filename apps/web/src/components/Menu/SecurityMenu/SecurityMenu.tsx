import { Box, Button } from "@maroni/components/ui";
import {
  PasswordAttemptsStatus,
  type SecurityClock,
  type SecurityGroup,
  SecurityPanel,
  useDynamicDrawerContext,
} from "@maroni/components";
import { useDownloadBackupFile } from "@maroni/state";
import { useRef, useState } from "react";

import { useColor } from "../../../styles/useColor";
import { lockWallet } from "../../../utils/lockWallet";
import {
  WEB_PASSWORD_FACTS,
  WEB_SECURITY_GROUP_TITLES,
  WEB_WRONG_PASSWORD_FACTS,
  webBackupFacts,
  webLimitFacts,
  webLockingFacts,
  webStorageFacts,
} from "../../../utils/securityFacts";
import { useHasVerifiedAccounts } from "../../Onboarding/VerificationFlow";
import { ChangePasswordMenu } from "../ChangePasswordMenu/ChangePasswordMenu";
import { DrawerContentWrapper } from "../DrawerContentWrapper";
import { usePasskeyUnlockGroup } from "./PasskeyUnlockSettings";

/** What `window.maroniApi.state().activeModal` reports while the Security page is open. */
export const SECURITY_DRAWER_ID = "security";

/**
 * How the wallet is protected in this browser. Its buttons open what the menu already offers:
 * the password change, locking and the backup download, under the same conditions as the menu.
 * Passkey unlock is turned on and off here, and only here.
 */
export const SecurityMenu = ({ clock }: { clock?: SecurityClock }) => {
  const color = useColor();
  const { openWith: openDrawer } = useDynamicDrawerContext();
  const hasVerified = useHasVerifiedAccounts();
  const saveBackup = useDownloadBackupFile();
  const passkey = usePasskeyUnlockGroup({ canLock: hasVerified });
  const passkeyUnlock = passkey.isOn;

  const [isLocking, setIsLocking] = useState(false);
  const lockingRef = useRef(false);
  const lock = async () => {
    if (lockingRef.current) {
      return;
    }
    lockingRef.current = true;
    setIsLocking(true);
    await lockWallet();
  };

  const groups: SecurityGroup[] = [
    { title: WEB_SECURITY_GROUP_TITLES.storage, facts: webStorageFacts({ passkeyUnlock }) },
    {
      title: WEB_SECURITY_GROUP_TITLES.password,
      facts: WEB_PASSWORD_FACTS,
      actions: (
        <Button onClick={() => openDrawer(<ChangePasswordMenu />)} size="lg" variant="tertiary">
          Change password
        </Button>
      ),
    },
    {
      title: WEB_SECURITY_GROUP_TITLES.locking,
      facts: webLockingFacts({ canLock: hasVerified, passkeyUnlock }),
      ...(hasVerified
        ? {
            actions: (
              <Button isDisabled={isLocking} onClick={lock} size="lg" variant="tertiary">
                Lock Maroni
              </Button>
            ),
          }
        : {}),
    },
    ...(passkey.group === null ? [] : [passkey.group]),
    {
      title: WEB_SECURITY_GROUP_TITLES.wrongPasswords,
      facts: WEB_WRONG_PASSWORD_FACTS,
      status: (
        <PasswordAttemptsStatus
          {...(clock === undefined ? {} : { clock })}
          attentionColor={color("red")}
        />
      ),
    },
    {
      title: WEB_SECURITY_GROUP_TITLES.backups,
      facts: webBackupFacts({ passkeyUnlock }),
      ...(hasVerified
        ? {
            actions: (
              <Button onClick={saveBackup} size="lg" variant="tertiary">
                Save backup
              </Button>
            ),
          }
        : {}),
    },
    { title: WEB_SECURITY_GROUP_TITLES.limits, facts: webLimitFacts({ passkeyUnlock }) },
  ];

  return (
    <DrawerContentWrapper title="Security">
      <Box marginTop={{ base: "36px", md: "40px" }} paddingBottom="40px">
        <SecurityPanel groups={groups} />
      </Box>
    </DrawerContentWrapper>
  );
};
