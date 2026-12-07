import { useCurrentAccount, useSelectNetwork, useSelectedNetwork } from "@maroni/state";
import { getAddressSchemeBadge } from "@maroni/tezos";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { ActionButton, BalanceDisplay, NetworkSwitch } from "./components";
import { FormPage } from "../../components/SendFlow/Tez";
import { useModal } from "../../providers/ModalProvider";
import { useOnboardingAuth } from "../../services/auth";
import {
  ArrowDown,
  ArrowUpRight,
  Repeat,
  Wallet,
  colors,
  fontSizes,
  fontWeights,
  radii,
  spacing,
} from "../../theme";

export const Home = () => {
  const currentAccount = useCurrentAccount()!;
  const network = useSelectedNetwork();
  const selectNetwork = useSelectNetwork();
  const { logout } = useOnboardingAuth();
  const { showModal } = useModal();

  const address = currentAccount.address.pkh;
  const schemeBadge = getAddressSchemeBadge(address);

  const handleLogout = async () => {
    const idp = "idp" in currentAccount ? currentAccount.idp : undefined;
    await logout(idp);
  };

  return (
    <View style={styles.container}>
      <BalanceDisplay address={address} />
      <View style={styles.actionsRow}>
        <ActionButton icon=<Wallet /> title="Buy" />
        <ActionButton icon=<Repeat /> title="Swap" />
        <ActionButton icon=<ArrowDown /> title="Receive" />
        <ActionButton
          icon=<ArrowUpRight size={24} />
          onPress={() => showModal(<FormPage sender={currentAccount} />)}
          title="Send"
        />
      </View>

      <View style={styles.welcomeSection}>
        <Text style={styles.welcomeHeading}>Welcome to the Home Screen!</Text>
        <NetworkSwitch network={network} selectNetwork={selectNetwork} />
      </View>

      <View style={styles.accountDetails}>
        <Text>Current network: {network.name}</Text>
        <Text>Label: {currentAccount.label}</Text>
        <Text>Address: {address}</Text>
        {schemeBadge && (
          <View style={styles.schemeBadge} testID="address-scheme-badge">
            <Text style={styles.schemeBadgeText}>{schemeBadge.label}</Text>
          </View>
        )}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => void handleLogout()}
        style={styles.logoutButton}
      >
        <Text style={styles.logoutButtonText}>Logout</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    paddingTop: spacing.xl,
    backgroundColor: colors.background,
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    width: "100%",
    marginVertical: spacing.xl,
  },
  welcomeSection: {
    alignItems: "center",
    marginTop: 50,
  },
  welcomeHeading: {
    color: colors.textSecondary,
    fontSize: fontSizes.xxl,
    fontWeight: fontWeights.bold,
  },
  accountDetails: {
    alignItems: "center",
    marginTop: spacing.xl,
    gap: spacing.xs,
  },
  schemeBadge: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.md,
  },
  schemeBadgeText: {
    color: colors.textSecondary,
    fontSize: fontSizes.xs,
    fontWeight: fontWeights.semibold,
  },
  logoutButton: {
    marginTop: spacing.xl,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
  },
  logoutButtonText: {
    color: colors.textPrimary,
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
  },
});
