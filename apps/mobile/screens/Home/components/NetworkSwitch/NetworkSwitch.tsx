import type React from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { spacing } from "../../../../theme";

interface NetworkSwitchProps {
  network: { name: string };
  selectNetwork: (network: string) => void;
}

export const NetworkSwitch: React.FC<NetworkSwitchProps> = ({ network, selectNetwork }) => {
  const isMainnet = network.name === "mainnet";
  const handleChange = (checked: boolean) => selectNetwork(checked ? "mainnet" : "shadownet");

  return (
    <View style={styles.container}>
      <Pressable onPress={() => handleChange(!isMainnet)}>
        <Text>Current network</Text>
      </Pressable>
      <Switch onValueChange={handleChange} testID="network-switch" value={isMainnet} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
});
