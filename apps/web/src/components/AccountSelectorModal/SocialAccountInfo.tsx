import {
  Box,
  Button,
  Flex,
  Heading,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
  VStack,
} from "@maroni/components/ui";
import { type SocialAccount } from "@maroni/core";
import { type ReactNode, useEffect, useState } from "react";
import { QRCode } from "react-qrcode-logo";

import { light } from "../../styles/colors";
import { AccountTileWrapper, getAccountDescription } from "../AccountTile";
import { AccountTileIcon } from "../AccountTile/AccountTileIcon";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";
import {
  CheckIcon,
  CopyIcon,
  KeyIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UserIcon,
  getProviderCopy,
  isKeyBackedUp,
  keyBackupStyles as styles,
  useBackupColors,
  useLatestAccount,
  useOpenKeyBackup,
} from "../SocialKeyBackup";

const COPIED_MS = 1_500;

const formatBackupDate = (iso: string | undefined) => {
  const date = iso === undefined ? undefined : new Date(iso);
  return date && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)
    : undefined;
};

/** Account info for social accounts: how the account is secured and whether its key is saved. */
export const SocialAccountInfo = ({ account: openedWith }: { account: SocialAccount }) => {
  const account = useLatestAccount(openedWith);
  const colors = useBackupColors();
  const openKeyBackup = useOpenKeyBackup();
  const [isQrShown, setIsQrShown] = useState(false);
  const provider = getProviderCopy(account.idp);
  const isBackedUp = isKeyBackedUp(account);
  const backupDate = formatBackupDate(account.backedUpAt);
  const pkh = account.address.pkh;

  const outline = { borderWidth: "1.5px", borderColor: colors.border };
  const qrToggle = (
    <Button
      className={`${styles["press"]} ${styles["focusRing"]}`}
      width="full"
      onClick={() => setIsQrShown(shown => !shown)}
      {...(isBackedUp ? {} : outline)}
      variant={isBackedUp ? "primary" : "outline"}
    >
      {isQrShown ? "Hide QR code" : "Show QR code"}
    </Button>
  );
  const backUp = (
    <Button
      className={`${styles["press"]} ${styles["focusRing"]}`}
      width="full"
      onClick={() => openKeyBackup(account)}
      {...(isBackedUp ? outline : {})}
      variant={isBackedUp ? "outline" : "primary"}
    >
      {isBackedUp ? "Back up secret key again" : "Back up secret key"}
    </Button>
  );

  return (
    <ModalContent>
      <ModalHeader marginBottom="22px">
        <ModalBackButton />
        <ModalCloseButton />
        <Heading size="xl">Account info</Heading>
      </ModalHeader>
      <ModalBody gap="22px">
        <VStack gap="12px">
          <AccountTileWrapper flexShrink={0} size="md">
            <AccountTileIcon account={account} size={38} />
          </AccountTileWrapper>
          <VStack gap="4px" maxWidth="100%">
            <Heading
              maxWidth="100%"
              color={colors.text}
              fontSize="22px"
              textAlign="center"
              letterSpacing="-0.01em"
              overflowWrap="anywhere"
            >
              {account.label}
            </Heading>
            <Text
              maxWidth="100%"
              color={colors.muted}
              textAlign="center"
              overflowWrap="anywhere"
              data-testid="account-description"
              size="sm"
            >
              {getAccountDescription(account)}
            </Text>
          </VStack>
          <CopyAddress address={pkh} />
        </VStack>

        {isQrShown ? (
          <VStack gap="12px">
            <Box
              padding="30px"
              background={light.grey.white}
              borderWidth="1.5px"
              borderColor={colors.border}
              borderRadius="30px"
            >
              <QRCode size={180} value={pkh} />
            </Box>
          </VStack>
        ) : (
          <Flex
            flexDirection="column"
            gap="16px"
            padding="20px"
            border="1.5px solid"
            borderColor={colors.border}
            borderRadius="22px"
          >
            <Heading as="h3" fontSize="15px" fontWeight="600">
              How this account is secured
            </Heading>
            <SecurityRow icon=<UserIcon /> title="Sign-in">
              Your {provider.account} opens this wallet. There is no password or seed phrase.
            </SecurityRow>
            <SecurityRow icon=<KeyIcon /> title="Secret key">
              Rebuilt from your {provider.name} sign-in whenever you sign a transaction. Maroni
              never stores it.
            </SecurityRow>
            {isBackedUp ? (
              <SecurityRow icon=<ShieldCheckIcon /> title="Secret key backed up" tone="green">
                {backupDate ? `Saved on ${backupDate}. ` : ""}Anyone who has the key can move the
                funds, so keep it where only you can reach it.
              </SecurityRow>
            ) : (
              <SecurityRow icon=<ShieldAlertIcon /> title="Not backed up" tone="amber">
                If this {provider.account} is deleted, suspended or locked, the funds here can't be
                reached. Backing up takes about a minute.
              </SecurityRow>
            )}
          </Flex>
        )}
      </ModalBody>
      <ModalFooter flexDirection="column" gap="10px">
        {isBackedUp ? (
          <>
            {qrToggle}
            {backUp}
          </>
        ) : (
          <>
            {backUp}
            {qrToggle}
          </>
        )}
      </ModalFooter>
    </ModalContent>
  );
};

/** Full address, copies on press; confirms with an icon swap and a polite announcement. */
const CopyAddress = ({ address }: { address: string }) => {
  const colors = useBackupColors();
  const [status, setStatus] = useState<"copied" | "failed" | null>(null);

  useEffect(() => {
    if (status === null) {
      return;
    }
    const timer = setTimeout(() => setStatus(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => setStatus("copied"),
      () => setStatus("failed")
    );

  return (
    <>
      <Button
        className={`${styles["mono"]} ${styles["press"]} ${styles["focusRing"]}`}
        gap="8px"
        maxWidth="100%"
        height="auto"
        minHeight="44px"
        padding="6px 16px"
        color={colors.text}
        fontSize="13px"
        fontWeight="400"
        whiteSpace="normal"
        background={colors.chip}
        onClick={copy}
        size="md"
        variant="ghost"
      >
        <span className={styles["visuallyHidden"]}>Copy address </span>
        <Box as="span" minWidth={0} textAlign="start" overflowWrap="anywhere">
          {address}
        </Box>
        <span className={styles["swap"]} aria-hidden="true">
          <span className={styles["swapIcon"]} data-shown={status !== "copied"}>
            <CopyIcon size={15} />
          </span>
          <span className={styles["swapIcon"]} data-shown={status === "copied"}>
            <CheckIcon size={15} />
          </span>
        </span>
      </Button>
      <span className={styles["visuallyHidden"]} aria-live="polite" role="status">
        {status === "copied" ? "Address copied" : status === "failed" ? "Couldn't copy" : ""}
      </span>
    </>
  );
};

const SecurityRow = ({
  icon,
  title,
  tone,
  children,
}: {
  icon: ReactNode;
  title: string;
  tone?: "amber" | "green";
  children: ReactNode;
}) => {
  const colors = useBackupColors();
  const text =
    tone === "amber" ? colors.amberText : tone === "green" ? colors.greenText : undefined;

  return (
    <Flex
      gap="12px"
      {...(tone && {
        padding: "14px",
        margin: "0 -12px -12px",
        background: tone === "amber" ? colors.amberBg : colors.greenBg,
        borderRadius: "14px",
      })}
    >
      <Flex
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
        width="36px"
        height="36px"
        color={
          tone === "amber" ? colors.amberIcon : tone === "green" ? colors.greenIcon : colors.text
        }
        background={tone ? colors.surface : colors.chip}
        borderRadius="full"
      >
        {icon}
      </Flex>
      <Flex flexDirection="column" gap="2px">
        <Text color={text ?? colors.text} fontWeight="600" size="sm">
          {title}
        </Text>
        <Text color={text ?? colors.muted} fontSize="13px" lineHeight="1.45">
          {children}
        </Text>
      </Flex>
    </Flex>
  );
};
