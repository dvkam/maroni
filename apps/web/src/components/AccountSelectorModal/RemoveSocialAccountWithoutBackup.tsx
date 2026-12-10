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
import { useEffect, useId, useRef } from "react";

import { AccountDescription, AccountTileWrapper } from "../AccountTile";
import { AccountTileIcon } from "../AccountTile/AccountTileIcon";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";
import {
  ShieldAlertIcon,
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
  offBoardNote: string | undefined;
  removeLabel: string;
  onRemove: () => Promise<void>;
}) => {
  const colors = useBackupColors();
  const openKeyBackup = useOpenKeyBackup();
  const getBalance = useGetAccountBalance();
  const provider = getProviderCopy(account.idp);
  const identity = account.signInIdentity;
  const balance = getBalance(account.address.pkh);
  // Each of the name and the identity is said once: an unrenamed account's name is its email.
  const subject = identity === account.label ? "it" : account.label;
  const signIn = identity
    ? `signing in with ${provider.name} as ${identity}`
    : `signing in with the ${provider.account} that opened it`;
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
          <AccountTileWrapper>
            <AccountTileIcon account={account} />
          </AccountTileWrapper>
          <Flex flex="1" flexDirection="column" gap="2px" minWidth={0}>
            <Text
              overflow="hidden"
              fontWeight="600"
              whiteSpace="nowrap"
              textOverflow="ellipsis"
              data-testid="account-name"
              size="md"
              title={account.label}
            >
              {account.label}
            </Text>
            <AccountDescription color={colors.muted} account={account} />
            {/* On phones the name needs the width, so balance and address go below it. */}
            <Text
              className={styles["mono"]}
              display={{ base: "block", md: "none" }}
              color={colors.muted}
              fontSize="12px"
            >
              {formatPkh(account.address.pkh)}
              {balance && ` · ${prettyTezAmount(balance)}`}
            </Text>
          </Flex>
          <Flex
            alignItems="flex-end"
            flexDirection="column"
            flexShrink={0}
            gap="2px"
            display={{ base: "none", md: "flex" }}
          >
            {balance && (
              <Text className={styles["tabular"]} fontWeight="600" size="md">
                {prettyTezAmount(balance)}
              </Text>
            )}
            <Text className={styles["mono"]} color={colors.muted} fontSize="12px">
              {formatPkh(account.address.pkh)}
            </Text>
          </Flex>
        </Flex>

        <Flex flexDirection="column" gap="8px">
          <Heading
            id={titleId}
            className={styles["balance"]}
            as="h3"
            fontSize="20px"
            lineHeight="1.3"
          >
            Remove this account without a backup?
          </Heading>
          <Text
            id={descriptionId}
            color={colors.muted}
            lineHeight="1.5"
            overflowWrap="anywhere"
            size="sm"
          >
            Maroni keeps no copy of this account's secret key. Once {subject} is removed, {signIn}{" "}
            is the only way back to {balance ? `its ${prettyTezAmount(balance)}` : "it"}.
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
