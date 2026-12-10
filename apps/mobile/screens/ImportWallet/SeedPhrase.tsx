import { CustomError } from "@maroni/utils";
import { validateMnemonic } from "bip39";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MNEMONIC_SIZE, MnemonicGrid, createEmptyMnemonic } from "./components/MnemonicGrid";
import { MnemonicPasswordModal } from "./components/MnemonicPasswordModal";
import { useAppForm } from "../../components/form";
import { useModal } from "../../providers/ModalProvider";
import {
  ArrowLeftCircle,
  ClipboardPaste,
  Trash2,
  colors,
  fontSizes,
  fontWeights,
  radii,
  spacing,
} from "../../theme";
import { ButtonLabel, PrimaryButton, PrimaryButtonLabel } from "../Onboarding/onboardingStyles";

export const SeedPhrase = () => {
  const router = useRouter();
  const { showModal } = useModal();
  const form = useAppForm({
    defaultValues: {
      mnemonic: createEmptyMnemonic(),
    },
    onSubmit: ({ value: { mnemonic } }) => {
      if (!validateMnemonic(mnemonic.map(({ val }) => val).join(" "))) {
        throw new CustomError("Invalid Mnemonic");
      }
      showModal(<MnemonicPasswordModal mnemonic={mnemonic} />, {
        snapPoints: [40],
      });
    },
  });

  const pasteMnemonic = async () => {
    const mnemonic = await Clipboard.getStringAsync();
    const words = mnemonic.split(" ");

    if (words.length > MNEMONIC_SIZE) {
      throw new CustomError(`the mnemonic must be ${MNEMONIC_SIZE} words long`);
    }

    words.forEach((word, i) => form.setFieldValue(`mnemonic[${i}].val`, word));
  };

  const clearAll = () => form.setFieldValue("mnemonic", createEmptyMnemonic());

  return (
    <form.AppForm>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <TouchableOpacity accessibilityRole="button" onPress={() => router.back()}>
            <ArrowLeftCircle size={28} />
          </TouchableOpacity>

          <View>
            <Text style={styles.heading}>Seed Phrase</Text>
            <Text style={styles.subtitle}>Enter your seed phrase to import wallet.</Text>
            <Text onPress={() => undefined} style={styles.helpLink}>
              Where can I find this?
            </Text>
          </View>
          <View style={styles.gridWrapper}>
            <MnemonicGrid form={form} />
          </View>
          <View style={styles.footer}>
            <View style={styles.secondaryActions}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => void pasteMnemonic()}
                style={styles.outlinedButton}
              >
                <ClipboardPaste size={24} />
                <ButtonLabel>Paste</ButtonLabel>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={clearAll}
                style={styles.outlinedButton}
              >
                <Trash2 size={24} />
                <ButtonLabel>Clear</ButtonLabel>
              </TouchableOpacity>
            </View>
            <PrimaryButton onPress={() => void form.handleSubmit()}>
              <PrimaryButtonLabel>Import</PrimaryButtonLabel>
            </PrimaryButton>
          </View>
        </View>
      </SafeAreaView>
    </form.AppForm>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    gap: spacing.lg,
  },
  heading: {
    paddingBottom: spacing.lg,
    fontSize: fontSizes.xxl,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  subtitle: {
    paddingBottom: spacing.sm,
    color: colors.textMuted,
  },
  helpLink: {
    color: colors.link,
    fontSize: fontSizes.sm,
  },
  gridWrapper: {
    flex: 1,
    justifyContent: "center",
  },
  footer: {
    flex: 1,
    justifyContent: "flex-end",
    paddingBottom: spacing.xl,
  },
  secondaryActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  outlinedButton: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
