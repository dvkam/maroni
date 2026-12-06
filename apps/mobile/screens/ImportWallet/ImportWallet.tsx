import { useRouter } from "expo-router";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ArrowLeftCircle, colors, fontSizes, fontWeights, spacing } from "../../theme";
import {
  ButtonLabel,
  PrimaryButton,
  PrimaryButtonLabel,
  SecondaryButton,
} from "../Onboarding/onboardingStyles";

export const ImportWallet = () => {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.back()}>
          <ArrowLeftCircle size={28} />
        </TouchableOpacity>

        <View style={styles.content}>
          <Text style={styles.heading}>How would you like to import your wallet?</Text>

          <View style={styles.actions}>
            <PrimaryButton onPress={() => router.push("/seed-phrase")}>
              <PrimaryButtonLabel>Seed Phrase</PrimaryButtonLabel>
            </PrimaryButton>
            <SecondaryButton>
              <ButtonLabel>Backup</ButtonLabel>
            </SecondaryButton>
            <SecondaryButton>
              <ButtonLabel>Secret Key</ButtonLabel>
            </SecondaryButton>
          </View>
        </View>
      </View>
    </SafeAreaView>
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
  content: {
    flex: 1,
  },
  heading: {
    fontSize: fontSizes.xxl,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  actions: {
    flex: 1,
    justifyContent: "flex-end",
    gap: spacing.md,
  },
});
