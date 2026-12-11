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
  WEB_BACKUP_FACTS,
  WEB_LIMIT_FACTS,
  WEB_PASSWORD_FACTS,
  WEB_SECURITY_GROUP_TITLES,
  WEB_STORAGE_FACTS,
  WEB_WRONG_PASSWORD_FACTS,
  webLockingFacts,
} from "../../../utils/securityFacts";
import { useHasVerifiedAccounts } from "../../Onboarding/VerificationFlow";
import { ChangePasswordMenu } from "../ChangePasswordMenu/ChangePasswordMenu";
import { DrawerContentWrapper } from "../DrawerContentWrapper";

/**
 * How the wallet is protected in this browser. Its buttons open what the menu already offers:
 * the password change, locking and the backup download, under the same conditions as the menu.
 */
export const SecurityMenu = ({ clock }: { clock?: SecurityClock }) => {
  const color = useColor();
  const { openWith: openDrawer } = useDynamicDrawerContext();
  const hasVerified = useHasVerifiedAccounts();
  const saveBackup = useDownloadBackupFile();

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
    { title: WEB_SECURITY_GROUP_TITLES.storage, facts: WEB_STORAGE_FACTS },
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
      facts: webLockingFacts({ canLock: hasVerified }),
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
    {
      title: WEB_SECURITY_GROUP_TITLES.wrongPasswords,
      facts: WEB_WRONG_PASSWORD_FACTS,
      status: (
        <PasswordAttemptsStatus
          {...(clock === undefined ? {} : { clock })}
          attentionColor={color("red")}
          mutedColor={color("600")}
        />
      ),
    },
    {
      title: WEB_SECURITY_GROUP_TITLES.backups,
      facts: WEB_BACKUP_FACTS,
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
    { title: WEB_SECURITY_GROUP_TITLES.limits, facts: WEB_LIMIT_FACTS },
  ];

  return (
    <DrawerContentWrapper title="Security">
      <Box marginTop={{ base: "36px", md: "40px" }} paddingBottom="40px">
        <SecurityPanel groups={groups} mutedColor={color("600")} />
      </Box>
    </DrawerContentWrapper>
  );
};
