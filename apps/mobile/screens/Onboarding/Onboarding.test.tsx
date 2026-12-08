import { fireEvent, render, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Text, TouchableOpacity, View } from "react-native";

import { Onboarding } from "./Onboarding";
import { useOnboardingData } from "./useOnboardingData";

const mockAuthHandlers = {
  onGoogleLogin: vi.fn().mockResolvedValue(undefined),
  onFacebookLogin: vi.fn().mockResolvedValue(undefined),
  onXLogin: vi.fn().mockResolvedValue(undefined),
  onRedditLogin: vi.fn().mockResolvedValue(undefined),
  onAppleLogin: vi.fn().mockResolvedValue(undefined),
  logout: vi.fn().mockResolvedValue(undefined),
};

vi.mock("../../services/auth", () => ({
  useOnboardingAuth: () => mockAuthHandlers,
}));

vi.mock("../../assets/images", () => ({
  images: {
    tezos: 1,
    google: 2,
    facebook: 3,
    twitter: 4,
    reddit: 5,
    apple: 6,
  },
}));

const OnboardingDataHarness = () => {
  const { strings, openTerms, openPrivacy } = useOnboardingData();
  return (
    <View>
      <Text testID="title">{strings.continueWith}</Text>
      <TouchableOpacity onPress={() => void openTerms()} testID="terms">
        <Text>Terms</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => void openPrivacy()} testID="privacy">
        <Text>Privacy</Text>
      </TouchableOpacity>
    </View>
  );
};

describe("Onboarding & useOnboardingData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("subscribes to deep link URLs, handles incoming events, and cleans up on unmount", async () => {
    let capturedListener: ((event: { url: string }) => void) | undefined;
    const remove = vi.fn();
    vi.mocked(Linking.addEventListener).mockImplementation((_type, listener) => {
      capturedListener = listener as (event: { url: string }) => void;
      return { remove } as unknown as ReturnType<typeof Linking.addEventListener>;
    });
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    const { getByTestId, unmount } = await render(<OnboardingDataHarness />);

    expect(getByTestId("title").props["children"]).toBe("Continue with:");
    expect(Linking.addEventListener).toHaveBeenCalledWith("url", expect.any(Function));

    capturedListener?.({ url: "maroni://auth?code=123" });
    expect(logSpy).toHaveBeenCalledWith("Deep link received:", "maroni://auth?code=123");

    await fireEvent.press(getByTestId("terms"));
    await fireEvent.press(getByTestId("privacy"));
    await waitFor(() => {
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://umamiwallet.com/tos.html");
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
        "https://umamiwallet.com/privacypolicy.html"
      );
    });

    await unmount();
    expect(remove).toHaveBeenCalledTimes(1);
    logSpy.mockRestore();
  });

  it("invokes all social login handlers when social buttons are pressed", async () => {
    const { root } = await render(<Onboarding />);
    type TreeNode = {
      props?: Record<string, unknown>;
      children?: (TreeNode | string)[];
    };
    const findBySource = (node: TreeNode, source: number): TreeNode | undefined => {
      if (node.props?.["source"] === source) {
        return node;
      }
      for (const child of node.children ?? []) {
        if (typeof child !== "string") {
          const match = findBySource(child, source);
          if (match) {
            return match;
          }
        }
      }
      return undefined;
    };

    for (const source of [2, 3, 4, 5, 6]) {
      const icon = findBySource(root as unknown as TreeNode, source);
      expect(icon).toBeDefined();
      await fireEvent.press(icon as unknown as Parameters<typeof fireEvent.press>[0]);
    }

    expect(mockAuthHandlers.onGoogleLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthHandlers.onFacebookLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthHandlers.onXLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthHandlers.onRedditLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthHandlers.onAppleLogin).toHaveBeenCalledTimes(1);
  });
});
