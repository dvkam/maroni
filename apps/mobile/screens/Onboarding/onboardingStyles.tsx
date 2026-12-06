import {
  Image,
  type ImageProps,
  StyleSheet,
  Text,
  type TextProps,
  TouchableOpacity,
  type TouchableOpacityProps,
  View,
  type ViewProps,
} from "react-native";
import { SafeAreaView, type SafeAreaViewProps } from "react-native-safe-area-context";

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
  },
  contentWrapper: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: "space-between",
  },
  styledImage: {
    width: "100%",
    height: 350,
    borderRadius: 15,
  },
  continueLabel: {
    marginTop: 35,
    alignSelf: "center",
    fontWeight: "600",
    fontSize: 16,
  },
  dividerWrapper: {
    flexDirection: "row",
    alignItems: "center",
  },
  dividerLine: {
    width: "47%",
    height: 1,
    backgroundColor: "#e1e1ef",
  },
  dividerLabel: {
    marginHorizontal: 10,
    fontWeight: "600",
    fontSize: 16,
  },
  styledButton: {
    borderRadius: 100,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: 15,
    marginTop: 10,
  },
  buttonsWrapper: {
    marginTop: 20,
  },
  primaryButton: {
    backgroundColor: "black",
  },
  secondaryButton: {
    backgroundColor: "#e1e1ef",
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: "600",
  },
  primaryButtonLabel: {
    color: "white",
  },
  footerLabel: {
    marginTop: 20,
  },
  linksWrapper: {
    flexDirection: "row",
    alignItems: "center",
  },
  styledLink: {
    textDecorationLine: "underline",
  },
  footerLinkLabel: {
    marginHorizontal: 10,
    fontWeight: "400",
    fontSize: 14,
    lineHeight: 18,
  },
  socialButtonsWrapper: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 30,
  },
  socialIconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  googleImage: {
    width: 20,
    height: 20,
  },
  facebookRedditImage: {
    width: 26,
    height: 26,
  },
  twitterImage: {
    width: 16,
    height: 16,
  },
  appleImage: {
    width: 22,
    height: 22,
  },
});

export const MainContainer = ({ style, ...props }: SafeAreaViewProps) => (
  <SafeAreaView {...props} style={[styles.mainContainer, style]} />
);

export const ContentWrapper = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.contentWrapper, style]} />
);

export const StyledImage = ({ style, ...props }: ImageProps) => (
  <Image {...props} style={[styles.styledImage, style]} />
);

export const ContinueLabel = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.continueLabel, style]} />
);

export const DividerWrapper = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.dividerWrapper, style]} />
);

export const DividerLine = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.dividerLine, style]} />
);

export const DividerLabel = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.dividerLabel, style]} />
);

export const ButtonsWrapper = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.buttonsWrapper, style]} />
);

export const PrimaryButton = ({ style, ...props }: TouchableOpacityProps) => (
  <TouchableOpacity {...props} style={[styles.styledButton, styles.primaryButton, style]} />
);

export const SecondaryButton = ({ style, ...props }: TouchableOpacityProps) => (
  <TouchableOpacity {...props} style={[styles.styledButton, styles.secondaryButton, style]} />
);

export const ButtonLabel = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.buttonLabel, style]} />
);

export const PrimaryButtonLabel = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.buttonLabel, styles.primaryButtonLabel, style]} />
);

export const FooterLabel = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.footerLabel, style]} />
);

export const LinksWrapper = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.linksWrapper, style]} />
);

export const StyledLink = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.styledLink, style]} />
);

export const FooterLinkLabel = ({ style, ...props }: TextProps) => (
  <Text {...props} style={[styles.footerLinkLabel, style]} />
);

export const SocialButtonsWrapper = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.socialButtonsWrapper, style]} />
);

export const SocialIconWrapper = ({ style, ...props }: ViewProps) => (
  <View {...props} style={[styles.socialIconWrapper, style]} />
);

export const GoogleImage = ({ style, ...props }: ImageProps) => (
  <Image {...props} style={[styles.googleImage, style]} />
);

export const FacebookRedditImage = ({ style, ...props }: ImageProps) => (
  <Image {...props} style={[styles.facebookRedditImage, style]} />
);

export const TwitterImage = ({ style, ...props }: ImageProps) => (
  <Image {...props} style={[styles.twitterImage, style]} />
);

export const AppleImage = ({ style, ...props }: ImageProps) => (
  <Image {...props} style={[styles.appleImage, style]} />
);
