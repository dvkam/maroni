import { StyleSheet, TouchableOpacity } from "react-native";

import { useModal } from "../../providers/ModalProvider";
import { X, colors, radii, spacing } from "../../theme";

export const ModalCloseButton = () => {
  const { hideModal } = useModal();

  return (
    <TouchableOpacity accessibilityRole="button" onPress={hideModal} style={styles.button}>
      <X />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    zIndex: 1000,
    borderRadius: radii.pill,
    padding: 10,
    backgroundColor: colors.surfaceSubtle,
  },
});
