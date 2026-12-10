import {
  Button,
  Flex,
  Heading,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { type SocialAccount } from "@maroni/core";
import { useGetAccountBalance } from "@maroni/state";
import { formatPkh, prettyTezAmount } from "@maroni/tezos";
import { type ReactNode, useEffect, useId, useRef } from "react";

import { AccountTileWrapper } from "../AccountTile";
import { AccountTileIcon } from "../AccountTile/AccountTileIcon";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";
import {
  ShieldAlertIcon,
  getAccountIdentity,
  getProviderCopy,
  keyBackupStyles as styles,
  useBackupColors,
  useOpenKeyBackup,
} from "../SocialKeyBackup";

/**
 * Removing a social account does not lose its funds: signing in again restores it. Without a
 * key backup, though, that sign-in becomes the only way back, so offer the backup first.
 */
export const RemoveSocialAccountWithoutBackup = ({
  account,
  offBoardNote,
  removeLabel,
  onRemove,
}: {
  account: SocialAccount;
  /** Extra text when removing the default account also off-boards the user. */
  offBoardNote: ReactNode;
  removeLabel: string;
  onRemove: () => Promise<void>;
}) => {
  const colors = useBackupColors();
  const openKeyBackup = useOpenKeyBackup();
  const getBalance = useGetAccountBalance();
  const provider = getProviderCopy(account.idp);
  const identity = getAccountIdentity(account.label);
  const balance = getBalance(account.address.pkh);
  const titleId = useId();
  const descriptionId = useId();
  const backUpRef = useRef<HTMLButtonElement>(null);

  // The least destructive choice gets focus.
  useEffect(() => backUpRef.current?.focus(), []);

  return (
    <ModalContent aria-describedby={descriptionId} aria-labelledby={titleId} role="alertdialog">
      <ModalHeader marginBottom="22px">
        <Heading size="xl">Remove account</Heading>
        <ModalBackButton />
        <ModalCloseButton />
      </ModalHeader>
      <ModalBody gap="18px">
        <Flex
          alignItems="center"
          gap="12px"
          padding="12px 14px"
          background={colors.chip}
          borderRadius="22px"
        >
          <AccountTileWrapper flexShrink={0}>
            <AccountTileIcon account={account} />
          </AccountTileWrapper>
          <Flex flex="1" flexDirection="column" gap="2px" minWidth={0}>
            <Text fontWeight="600" overflowWrap="anywhere" size="md">
              {account.label}
            </Text>
            <Text color={colors.muted} size="sm">
              {account.idp === "email" ? "Email sign-in" : provider.name} ·{" "}
              <Text as="span" className={styles["mono"]} fontSize="12px">
                {formatPkh(account.address.pkh)}
              </Text>
            </Text>
          </Flex>
          {balance && (
            <Text className={styles["tabular"]} flexShrink={0} fontWeight="600" size="md">
              {prettyTezAmount(balance)}
            </Text>
          )}
        </Flex>

        <Flex flexDirection="column" gap="8px">
          <Heading
            id={titleId}
            className={styles["balance"]}
            as="h3"
            fontSize="20px"
            lineHeight="1.3"
            overflowWrap="anywhere"
          >
            Remove {account.label} without a backup?
          </Heading>
          <Text
            id={descriptionId}
            color={colors.muted}
            lineHeight="1.5"
            overflowWrap="anywhere"
            size="sm"
          >
            Maroni keeps no copy of this account's secret key. Once{" "}
            {identity === account.label ? "it" : account.label} is removed, signing in with{" "}
            {provider.name}
            {identity ? ` as ${identity}` : ""} is the only way back to{" "}
            {balance ? `its ${prettyTezAmount(balance)}` : "it"}.
          </Text>
        </Flex>

        <Flex gap="12px" padding="14px" background={colors.amberBg} borderRadius="16px">
          <Flex
            alignItems="center"
            justifyContent="center"
            flexShrink={0}
            width="36px"
            height="36px"
            color={colors.amberIcon}
            background={colors.surface}
            borderRadius="full"
          >
            <ShieldAlertIcon />
          </Flex>
          <Flex flexDirection="column" gap="2px">
            <Text color={colors.amberText} fontWeight="600" size="sm">
              If you lose that {provider.account}, the funds are gone
            </Text>
            <Text color={colors.amberText} fontSize="13px" lineHeight="1.45">
              No one can reach them after that, including Maroni. A backed-up secret key would still
              open this account.
            </Text>
          </Flex>
        </Flex>

        {offBoardNote && (
          <Text color={colors.muted} fontSize="13px" lineHeight="1.45" whiteSpace="pre-line">
            {offBoardNote}
          </Text>
        )}
      </ModalBody>
      <ModalFooter flexDirection="column" gap="10px">
        <Button
          ref={backUpRef}
          className={`${styles["press"]} ${styles["focusRing"]}`}
          width="full"
          onClick={() => openKeyBackup(account)}
          variant="primary"
        >
          Back up first
        </Button>
        <Button
          className={`${styles["press"]} ${styles["focusRing"]}`}
          width="full"
          color={colors.error}
          borderColor={colors.error}
          borderWidth="1.5px"
          onClick={onRemove}
          variant="outline"
        >
          {removeLabel}
        </Button>
      </ModalFooter>
    </ModalContent>
  );
};
