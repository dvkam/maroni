import { StyleSheet, Text, View } from "react-native";

import { colors, spacing } from "../../../theme";

export default function Explore() {
  return (
    <View style={styles.container}>
      <Text>Explore screen</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    paddingTop: spacing.xl,
    backgroundColor: colors.background,
  },
});
