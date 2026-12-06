import type React from "react";
import { StyleSheet, Text, TouchableOpacity, type TouchableOpacityProps, View } from "react-native";

import { colors, radii } from "../../../../theme";

type ActionButtonComponentProps = {
  title: string;
  icon: React.JSX.Element;
} & TouchableOpacityProps;

export const ActionButton: React.FC<ActionButtonComponentProps> = ({
  title,
  icon,
  style,
  ...props
}) => (
  <View style={styles.container}>
    <TouchableOpacity accessibilityRole="button" style={[styles.button, style]} {...props}>
      {icon}
    </TouchableOpacity>
    <Text>{title}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  button: {
    alignItems: "center",
    justifyContent: "center",
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
});
