import { StyleSheet, TouchableOpacity } from "react-native";

import { useModal } from "../../providers/ModalProvider";
import { ArrowLeft, colors, radii, spacing } from "../../theme";

type ModalBackButtonProps = {
  goBack?: () => void;
};

export const ModalBackButton = ({ goBack }: ModalBackButtonProps) => {
  const { hideModal } = useModal();

  return (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={goBack ?? hideModal}
      style={styles.button}
    >
      <ArrowLeft />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    top: spacing.md,
    left: spacing.md,
    zIndex: 1000,
    borderRadius: radii.pill,
    padding: 10,
    backgroundColor: colors.surfaceSubtle,
  },
});
