import { StyleSheet, View } from "react-native";

import { AccountBadge } from "../AccountBadge";
import { HeaderIcon } from "../HeaderIcon";

export const Header = () => (
  <View style={styles.container}>
    <AccountBadge />

    <View style={styles.actions}>
      <HeaderIcon />
      <HeaderIcon />
      <HeaderIcon />
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    paddingHorizontal: 10,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "35%",
  },
});
