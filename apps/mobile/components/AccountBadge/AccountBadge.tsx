import { StyleSheet, Text, View } from "react-native";

import { colors, radii } from "../../theme";

export const AccountBadge = () => (
  <View style={styles.container}>
    <View style={styles.avatar} />
    <Text>Account</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  avatar: {
    width: 24,
    height: 24,
    marginRight: 5,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
});
