import { Button } from "@maroni/components/ui";
import {
  PasswordAttemptsStatus,
  type SecurityClock,
  type SecurityGroup,
  SecurityPanel,
  useDynamicModalContext,
} from "@maroni/components";

import { ChangePasswordForm } from "../../components/ChangePassword/ChangePasswordForm";
import colors from "../../style/colors";
import {
  DESKTOP_BACKUP_FACTS,
  DESKTOP_LIMIT_FACTS,
  DESKTOP_LOCKING_FACTS,
  DESKTOP_PASSWORD_FACTS,
  DESKTOP_SECURITY_GROUP_TITLES,
  DESKTOP_STORAGE_FACTS,
  DESKTOP_WRONG_PASSWORD_FACTS,
} from "../../utils/securityFacts";
import { useSaveBackup } from "../../utils/useSaveBackup";
import { useLockMaroni } from "../../vault/useLockMaroni";

/**
 * How the wallet is protected on this computer. Its buttons open the password change and the
 * backup download that the settings already offer, and lock Maroni as the side menu does.
 */
export const SecuritySettings = ({ clock }: { clock?: SecurityClock }) => {
  const { openWith } = useDynamicModalContext();
  const { onOpen: openSaveBackup, content: saveBackupModal } = useSaveBackup();
  const { isLocking, lock } = useLockMaroni();

  const groups: SecurityGroup[] = [
    { title: DESKTOP_SECURITY_GROUP_TITLES.storage, facts: DESKTOP_STORAGE_FACTS },
    {
      title: DESKTOP_SECURITY_GROUP_TITLES.password,
      facts: DESKTOP_PASSWORD_FACTS,
      actions: (
        <Button onClick={() => openWith(<ChangePasswordForm />)} size="lg" variant="tertiary">
          Change password
        </Button>
      ),
    },
    {
      title: DESKTOP_SECURITY_GROUP_TITLES.locking,
      facts: DESKTOP_LOCKING_FACTS,
      actions: (
        <Button isDisabled={isLocking} onClick={lock} size="lg" variant="tertiary">
          Lock Maroni
        </Button>
      ),
    },
    {
      title: DESKTOP_SECURITY_GROUP_TITLES.wrongPasswords,
      facts: DESKTOP_WRONG_PASSWORD_FACTS,
      status: (
        <PasswordAttemptsStatus
          {...(clock === undefined ? {} : { clock })}
          attentionColor={colors.orange}
        />
      ),
    },
    {
      title: DESKTOP_SECURITY_GROUP_TITLES.backups,
      facts: DESKTOP_BACKUP_FACTS,
      actions: (
        <Button onClick={openSaveBackup} size="lg" variant="tertiary">
          Download backup file
        </Button>
      ),
    },
    { title: DESKTOP_SECURITY_GROUP_TITLES.limits, facts: DESKTOP_LIMIT_FACTS },
  ];

  return (
    <>
      {saveBackupModal}
      <SecurityPanel groups={groups} />
    </>
  );
};
