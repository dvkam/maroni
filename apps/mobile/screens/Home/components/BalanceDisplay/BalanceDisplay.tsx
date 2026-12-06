import { useGetAccountBalance, useGetDollarBalance } from "@maroni/state";
import { prettyTezAmount } from "@maroni/tezos";
import type React from "react";
import { StyleSheet, Text, View } from "react-native";

import { fontSizes, fontWeights } from "../../../../theme";

interface BalanceDisplayProps {
  address: string;
}

export const BalanceDisplay: React.FC<BalanceDisplayProps> = ({ address }) => {
  const balance = prettyTezAmount(useGetAccountBalance()(address) ?? 0);
  const balanceInUsd = useGetDollarBalance()(address);

  return (
    <View style={styles.container}>
      <Text style={styles.caption}>Balance</Text>
      <Text style={styles.balance}>{balance}</Text>
      <Text style={styles.caption}>${balanceInUsd?.toString() ?? "0.00"}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  caption: {
    fontSize: fontSizes.xs,
  },
  balance: {
    marginTop: 5,
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.bold,
  },
});
