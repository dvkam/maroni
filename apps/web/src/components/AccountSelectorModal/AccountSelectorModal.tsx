import {
  Box,
  Button,
  Center,
  Flex,
  Heading,
  IconButton,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
  VStack,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import {
  type Account,
  type ImplicitAccount,
  type MnemonicAccount,
  getAccountGroupLabel,
} from "@maroni/core";
import {
  accountsActions,
  useDefaultAccount,
  useGetAccountBalance,
  useImplicitAccounts,
  useRemoveMnemonic,
  useRemoveNonMnemonic,
} from "@maroni/state";
import { prettyTezAmount } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { Fragment, useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";

import { AccountSelectorPopover } from "./AccountSelectorPopover";
import { PlusCircleIcon, TrashIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { trackAccountEvent } from "../../utils/analytics";
import { AccountTile } from "../AccountTile";
import tileStyles from "../AccountTile/AccountTile.module.css";
import { ModalCloseButton } from "../CloseButton";
import { CopyAddressButton } from "../CopyAddressButton";
import { DeriveMnemonicAccountModal } from "./DeriveMnemonicAccountModal";
import { ConfirmationModal } from "../ConfirmationModal";
import {
  getRemoveDefaultAccountDescription,
  handleRemoveDefaultAccount,
} from "./RemoveAccountModal";
import { OnboardOptionsModal } from "../Onboarding/OnboardOptions";
import { useIsAccountVerified } from "../Onboarding/VerificationFlow";
import {
  BackUpKeyLine,
  KeyBackedUpBadge,
  isKeyBackedUp,
  keyBackupStyles,
  needsKeyBackup,
} from "../SocialKeyBackup";

const GROUP_HEADINGS: Record<ImplicitAccount["type"], string> = {
  social: "Social sign-in",
  mnemonic: "Seed phrase",
  ledger: "Ledger",
  secret_key: "Secret key",
};
const GROUP_ORDER = Object.keys(GROUP_HEADINGS);

type AccountGroup = {
  /** The group label from core; removal and its confirmation text are keyed by it. */
  key: string;
  type: ImplicitAccount["type"];
  heading: string;
  accounts: ImplicitAccount[];
};

/** Accounts grouped by what opens them, social sign-in first. Several seed phrases are numbered. */
export const groupAccounts = (accounts: ImplicitAccount[]): AccountGroup[] => {
  const groups = new Map<string, AccountGroup>();
  for (const account of accounts) {
    const key = getAccountGroupLabel(account);
    const group = groups.get(key) ?? {
      key,
      type: account.type,
      heading: GROUP_HEADINGS[account.type],
      accounts: [],
    };
    group.accounts.push(account);
    groups.set(key, group);
  }

  const ordered = [...groups.values()].sort(
    (a, b) => GROUP_ORDER.indexOf(a.type) - GROUP_ORDER.indexOf(b.type)
  );
  const seedPhrases = ordered.filter(group => group.type === "mnemonic");
  if (seedPhrases.length > 1) {
    seedPhrases.forEach((group, index) => (group.heading = `Seed phrase ${index + 1}`));
  }
  return ordered;
};

export const AccountSelectorModal = () => {
  const implicitAccounts = useImplicitAccounts();
  const color = useColor();
  const getBalance = useGetAccountBalance();
  const isVerified = useIsAccountVerified();
  const removeMnemonic = useRemoveMnemonic();
  const removeNonMnemonic = useRemoveNonMnemonic();
  const { openWith, goBack, onClose } = useDynamicModalContext();
  const defaultAccount = useDefaultAccount();
  const lastItemRef = useRef<HTMLDivElement>(null);
  const [showShadow, setShowShadow] = useState(false);

  if (!defaultAccount) {
    throw new CustomError("Default account not found. This should never happen.");
  }

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) {
          setShowShadow(!entry.isIntersecting);
        }
      },
      {
        threshold: 1,
      }
    );

    if (lastItemRef.current) {
      observer.observe(lastItemRef.current);
    }

    return () => observer.disconnect();
  }, []);

  const dispatch = useDispatch();

  const groups = groupAccounts(implicitAccounts);

  const showDeriveAccountButton = (account?: ImplicitAccount) =>
    account && account.type === "mnemonic";

  const buttonLabel = (isDefaultAccount: boolean) =>
    isDefaultAccount ? "Remove & off-board" : "Remove";
  const description = (isDefaultAccount: boolean, type: string) => {
    const isMnemonic = type.toLowerCase().includes("seedphrase");

    if (isDefaultAccount) {
      return getRemoveDefaultAccountDescription(type);
    } else if (isMnemonic) {
      return (
        <>
          {`Are you sure you want to remove all accounts derived from the ${type}? You will need to manually import them again. \n\n`}
          <b>
            Make sure your mnemonic phrase is securely saved. Losing this phrase could result in
            permanent loss of access to your data.
          </b>
        </>
      );
    } else {
      return `Are you sure you want to remove all of your ${type}? You will need to manually import them again.`;
    }
  };

  const handleAddAccount = () => {
    trackAccountEvent("add_account");

    return openWith(<OnboardOptionsModal />);
  };

  const onRemove = (type: string, accounts: Account[]) => {
    const account = accounts[0];

    const isDefaultAccount = accounts.some(a => a.address.pkh === defaultAccount.address.pkh);

    return openWith(
      <ConfirmationModal
        buttonLabel={buttonLabel(isDefaultAccount)}
        closeOnSubmit={isDefaultAccount}
        description={description(isDefaultAccount, type)}
        onSubmit={async () => {
          if (isDefaultAccount) {
            await handleRemoveDefaultAccount();
          } else if (account) {
            if (account.type === "mnemonic") {
              removeMnemonic(account.seedFingerPrint);
            } else if (account.type !== "multisig") {
              removeNonMnemonic(account.type);
            }
            goBack();
          }
        }}
        title="Remove all accounts"
      />
    );
  };

  return (
    <ModalContent padding={{ base: "24px 8px 20px", md: "28px 24px 24px" }}>
      <ModalCloseButton />
      <ModalHeader marginBottom="14px" paddingX="16px" textAlign="start">
        <Heading size="xl">Accounts</Heading>
      </ModalHeader>
      <ModalBody flexDirection="column">
        <VStack overflowY="auto" width="100%" maxHeight="430px" spacing="18px">
          {groups.map(({ key, heading, accounts }) => (
            <Flex key={key} flexDirection="column" gap="2px" width="100%">
              <Center justifyContent="space-between" minHeight="32px" paddingLeft="16px">
                <Heading as="h3" color={color("600")} fontSize="13px" fontWeight="600">
                  {heading}
                </Heading>
                {isVerified && (
                  <Flex gap="4px">
                    {showDeriveAccountButton(accounts[0]) && (
                      <IconButton
                        className={tileStyles["tallHitArea"]}
                        color={color("500")}
                        aria-label={`Add ${heading} account`}
                        icon=<PlusCircleIcon />
                        onClick={() => {
                          trackAccountEvent("derive_account_from_mnemonic");

                          return openWith(
                            <DeriveMnemonicAccountModal account={accounts[0] as MnemonicAccount} />
                          );
                        }}
                        size="sm"
                        variant="ghost"
                      />
                    )}
                    <IconButton
                      className={tileStyles["tallHitArea"]}
                      color={color("500")}
                      aria-label={`Remove ${heading} accounts`}
                      icon=<TrashIcon />
                      onClick={() => onRemove(key, accounts)}
                      size="sm"
                      variant="ghost"
                    />
                  </Flex>
                )}
              </Center>
              {accounts.map(account => {
                const address = account.address.pkh;
                const balance = getBalance(address);
                const onClick = () => {
                  dispatch(accountsActions.setCurrent(address));
                  onClose();
                };

                const balanceText = (
                  <Text
                    className={keyBackupStyles["tabular"]}
                    color={color("900")}
                    fontWeight="600"
                    whiteSpace="nowrap"
                    size="sm"
                  >
                    {balance ? prettyTezAmount(balance) : "\u00A0"}
                  </Text>
                );
                // The button's padding is pulled out on the side it lines up with.
                const addressButton = (align: "start" | "end") => (
                  <CopyAddressButton
                    className={`${keyBackupStyles["mono"]} ${tileStyles["tallHitArea"]}`}
                    left={align === "start" ? "-8px" : "8px"}
                    fontSize="12px"
                    address={address}
                  />
                );

                return (
                  <Fragment key={address}>
                    <AccountTile
                      borderRadius="22px"
                      account={account}
                      // On phones the name needs the width, so balance and address go below it.
                      details={
                        <Flex
                          alignItems="center"
                          flexWrap="wrap"
                          columnGap="12px"
                          display={{ base: "flex", md: "none" }}
                        >
                          {addressButton("start")}
                          {balanceText}
                        </Flex>
                      }
                      nameAdornment={isKeyBackedUp(account) && <KeyBackedUpBadge />}
                      onClick={onClick}
                    >
                      <Flex
                        alignItems="flex-end"
                        flexDirection="column"
                        flexShrink={0}
                        gap="2px"
                        display={{ base: "none", md: "flex" }}
                      >
                        {balanceText}
                        {addressButton("end")}
                      </Flex>
                      {isVerified && <AccountSelectorPopover account={account} />}
                    </AccountTile>
                    {isVerified && needsKeyBackup(account) && <BackUpKeyLine account={account} />}
                  </Fragment>
                );
              })}
            </Flex>
          ))}

          {/* This is a hack to toggle the shadow on the footer button*/}
          <Box ref={lastItemRef} paddingBottom="40px" />
        </VStack>
      </ModalBody>
      <ModalFooter
        position="relative"
        height="23px"
        margin="0"
        paddingX={{ base: "32px", md: "42px" }}
      >
        <Flex
          position="absolute"
          top="-25px"
          justifyContent="center"
          width="full"
          padding="8px"
          background="white"
          borderRadius="100px"
          boxShadow={
            showShadow
              ? color(
                  "0px -4px 10px 0px rgba(45, 55, 72, 0.10)",
                  "0px -4px 10px 0px rgba(0, 0, 0, 0.20)"
                )
              : "transparent"
          }
          backdropFilter="blur(40px)"
        >
          <Button width="full" onClick={handleAddAccount} variant="primary">
            Add account
          </Button>
        </Flex>
      </ModalFooter>
    </ModalContent>
  );
};
