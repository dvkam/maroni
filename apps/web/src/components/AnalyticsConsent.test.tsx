import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";
import { type Mock } from "vitest";

import { AnalyticsConsent } from "./AnalyticsConsent";
import { render, screen, userEvent, waitFor } from "../testUtils";
import { trackButtonClick } from "../utils/analytics";
import {
  ANALYTICS_CONSENT_KEY,
  getAnalyticsConsent,
  setAnalyticsConsent,
} from "../utils/analyticsConsent";
import hotjar from "../utils/hotjar";

const mockInit = vi.fn();
const mockStateChange = vi.fn();
const gtag = (window as Window & { gtag?: Mock }).gtag;

vi.mock("@hotjar/browser", () => ({
  __esModule: true,
  default: {
    init: (...args: unknown[]) => mockInit(...args),
    stateChange: (...args: unknown[]) => mockStateChange(...args),
  },
}));

describe("AnalyticsConsent", () => {
  it("does not send events before consent or after declining", async () => {
    const user = userEvent.setup();
    render(<AnalyticsConsent />);

    trackButtonClick("onboarding", "create_new_wallet");
    hotjar.stateChange("onboardOptions");
    await user.click(screen.getByRole("button", { name: "Decline analytics" }));
    expect(getAnalyticsConsent()).toBe("declined");

    trackButtonClick("onboarding", "create_new_wallet");
    hotjar.stateChange("onboardOptions");
    expect(gtag).not.toHaveBeenCalled();
    expect(mockInit).not.toHaveBeenCalled();
  });

  it("starts analytics for users who opt in and keeps their events", async () => {
    const user = userEvent.setup();
    render(<AnalyticsConsent />);

    await user.click(screen.getByRole("button", { name: "Allow analytics" }));
    expect(getAnalyticsConsent()).toBe("allowed");

    trackButtonClick("onboarding", "create_new_wallet");
    hotjar.stateChange("onboardOptions");

    expect(gtag).toHaveBeenCalledWith("event", "button_click", {
      surface: "web",
      section: "onboarding",
      action: "create_new_wallet",
    });
    await waitFor(() => expect(mockInit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockStateChange).toHaveBeenCalledWith("onboardOptions"));
  });

  it("reloads a tab with running analytics when another tab declines", () => {
    mockWindowLocation();
    try {
      setAnalyticsConsent(true);
      render(<AnalyticsConsent />);
      setAnalyticsConsent(false);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: ANALYTICS_CONSENT_KEY,
          oldValue: "allowed",
          newValue: "declined",
        })
      );
      expect(window.location.reload).toHaveBeenCalledTimes(1);
    } finally {
      restoreOriginalWindowLocation();
    }
  });

  it("remembers a declined preference on later visits", () => {
    setAnalyticsConsent(false);
    render(<AnalyticsConsent />);

    expect(screen.queryByRole("button", { name: "Allow analytics" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analytics preferences" })).toBeInTheDocument();
  });
});
