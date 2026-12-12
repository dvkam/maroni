import { useColorMode, useReduceMotionSetting } from "@maroni/components/ui";
import { useDynamicDrawerContext, useDynamicModalContext } from "@maroni/components";
import { useDownloadBackupFile } from "@maroni/state";
import { useRef, useState } from "react";

import { AddressBookMenu } from "./AddressBookMenu/AddressBookMenu";
import { AppsMenu } from "./AppsMenu/AppsMenu";
import { ChangePasswordMenu } from "./ChangePasswordMenu/ChangePasswordMenu";
import { GenericMenu } from "./GenericMenu";
import { LogoutModal } from "./LogoutModal";
import { NetworkMenu } from "./NetworkMenu/NetworkMenu";
import { SECURITY_DRAWER_ID, SecurityMenu } from "./SecurityMenu/SecurityMenu";
import { type TMenuSwitch } from "./types";
import {
  AlertCircleIcon,
  BookIcon,
  CodeSandboxIcon,
  DownloadIcon,
  LockIcon,
  LogoutIcon,
  MoonIcon,
  RadioIcon,
  ShieldCheckIcon,
  ShieldIcon,
  SunIcon,
  UserPlusIcon,
  WindIcon,
} from "../../assets/icons";
import { lockWallet } from "../../utils/lockWallet";
import { OnboardOptionsModal } from "../Onboarding/OnboardOptions";
import { useHasVerifiedAccounts, useIsAccountVerified } from "../Onboarding/VerificationFlow";
import { ErrorLogsMenu } from "./ErrorLogsMenu/ErrorLogsMenu";

export const Menu = ({ onWalletConnect }: { onWalletConnect: (uri: string) => Promise<void> }) => {
  const { openWith: openModal } = useDynamicModalContext();
  const { openWith: openDrawer } = useDynamicDrawerContext();
  const { colorMode, toggleColorMode } = useColorMode();
  const reduceMotionSetting = useReduceMotionSetting();
  const hasVerified = useHasVerifiedAccounts();
  const isSelectedAccountVerified = useIsAccountVerified();
  const saveBackup = useDownloadBackupFile();

  const isDarkColorMode = colorMode === "dark";
  const colorModeSwitchLabel = "Dark mode";
  const ColorModeSwitchIcon = () => (isDarkColorMode ? <MoonIcon /> : <SunIcon />);

  const [isLocking, setIsLocking] = useState(false);
  const lockingRef = useRef(false);

  const handleLockOut = async () => {
    if (lockingRef.current) {
      return;
    }
    lockingRef.current = true;
    setIsLocking(true);
    await lockWallet();
  };

  const addressBook = {
    label: "Address book",
    icon: <BookIcon />,
    onClick: () => openDrawer(<AddressBookMenu />),
    hasArrow: true,
  };
  const addAccount = {
    label: "Add account",
    icon: <UserPlusIcon />,
    onClick: () => openModal(<OnboardOptionsModal />),
    hasArrow: false,
  };
  const backup = {
    label: "Save backup",
    icon: <DownloadIcon />,
    onClick: saveBackup,
    hasArrow: false,
  };
  const apps = {
    label: "Apps",
    icon: <CodeSandboxIcon />,
    onClick: () => openDrawer(<AppsMenu onWalletConnect={onWalletConnect} />),
    hasArrow: true,
  };
  const changePassword = {
    label: "Password",
    icon: <ShieldIcon />,
    onClick: () => openDrawer(<ChangePasswordMenu />),
    hasArrow: true,
  };
  const security = {
    label: "Security",
    icon: <ShieldCheckIcon />,
    onClick: () => openDrawer(<SecurityMenu />, { modalId: SECURITY_DRAWER_ID }),
    hasArrow: true,
  };
  const errorLogs = {
    label: "Error logs",
    icon: <AlertCircleIcon />,
    onClick: () => openDrawer(<ErrorLogsMenu />),
  };
  const network = {
    label: "Network",
    icon: <RadioIcon />,
    onClick: () => openDrawer(<NetworkMenu />),
    hasArrow: true,
  };
  const lock = {
    label: "Lock Maroni",
    icon: <LockIcon />,
    isDisabled: isLocking,
    onClick: handleLockOut,
  };

  const signOut = {
    label: "Sign Out",
    icon: <LogoutIcon />,
    onClick: () => openModal(<LogoutModal />),
  };

  const coreMenuItems = hasVerified
    ? [addAccount, addressBook, changePassword, security, backup, apps, errorLogs]
    : [addAccount, changePassword, security, errorLogs];

  if (isSelectedAccountVerified) {
    coreMenuItems.splice(coreMenuItems.length - 1, 0, network);
  }

  const darkMode: TMenuSwitch = {
    kind: "switch",
    label: colorModeSwitchLabel,
    icon: <ColorModeSwitchIcon />,
    isChecked: isDarkColorMode,
    onChange: toggleColorMode,
  };
  const reduceMotion: TMenuSwitch = {
    kind: "switch",
    label: reduceMotionSetting.label,
    icon: <WindIcon />,
    description: reduceMotionSetting.description,
    isChecked: reduceMotionSetting.isChecked,
    isDisabled: reduceMotionSetting.isDisabled,
    onChange: reduceMotionSetting.setChecked,
  };

  const themeMenuItems = [darkMode, reduceMotion];

  const logoutMenuItems = [...(hasVerified ? [lock] : []), signOut];

  const menuItems = [coreMenuItems, themeMenuItems, logoutMenuItems];

  return <GenericMenu menuItems={menuItems} />;
};
