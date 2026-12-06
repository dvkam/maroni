import { StyleSheet, TouchableOpacity } from "react-native";

import { colors, radii } from "../../theme";

export const HeaderIcon = () => (
  <TouchableOpacity accessibilityRole="button" style={styles.button} />
);

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
    width: 30,
    height: 30,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceMuted,
  },
});
