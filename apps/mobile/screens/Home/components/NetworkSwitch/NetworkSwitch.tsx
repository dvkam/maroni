import type React from "react";
import { StyleSheet, Switch, Text, View } from "react-native";

import { spacing } from "../../../../theme";

interface NetworkSwitchProps {
  network: { name: string };
  selectNetwork: (network: string) => void;
}

export const NetworkSwitch: React.FC<NetworkSwitchProps> = ({ network, selectNetwork }) => (
  <View style={styles.container}>
    <Text>Current network</Text>
    <Switch
      onValueChange={checked => selectNetwork(checked ? "mainnet" : "shadownet")}
      testID="network-switch"
      value={network.name === "mainnet"}
    />
  </View>
);

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
});
