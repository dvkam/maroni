import { useSelectedNetwork } from "@maroni/state";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import {
  Check,
  ExternalLink,
  colors,
  fontSizes,
  fontWeights,
  radii,
  spacing,
} from "../../../theme";

type SuccessStepProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hash: string;
};

export const SuccessStep = ({ open, onOpenChange, hash }: SuccessStepProps) => {
  const network = useSelectedNetwork();
  const router = useRouter();
  const tzktUrl = `${network.tzktExplorerUrl}/${hash}`;

  const handleClose = () => {
    onOpenChange(false);
  };

  const handleViewOperations = () => {
    onOpenChange(false);
    router.push("/home");
  };

  const handleViewInTzkt = async () => {
    await Linking.openURL(tzktUrl);
  };

  return (
    <Modal
      animationType="fade"
      onDismiss={handleClose}
      onRequestClose={handleClose}
      transparent
      visible={open}
    >
      <View style={styles.backdrop}>
        <Pressable onPress={handleClose} style={styles.overlay} />
        <View style={styles.card}>
          <View style={styles.content}>
            <Check color={colors.success} size={24} />

            <Text style={styles.title}>Operation Submitted</Text>

            <Text style={styles.description}>
              You can follow this operation&apos;s progress in the Operations section.{"\n"}
              It may take up to 30 seconds to appear.
            </Text>

            <View style={styles.actions}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={handleViewOperations}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>See all Operations</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => void handleViewInTzkt()}
                style={styles.outlinedButton}
              >
                <ExternalLink color={colors.textPrimary} size={18} />
                <Text style={styles.outlinedButtonText}>View in TzKT</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: colors.background,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  content: {
    alignItems: "center",
    gap: spacing.lg,
  },
  title: {
    textAlign: "center",
    fontSize: fontSizes.xxl,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  description: {
    color: colors.textMuted,
    fontSize: fontSizes.md,
    textAlign: "center",
  },
  actions: {
    width: "100%",
    gap: spacing.md,
  },
  primaryButton: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  primaryButtonText: {
    color: colors.textOnPrimary,
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
  },
  outlinedButton: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  outlinedButtonText: {
    color: colors.textPrimary,
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
  },
});
