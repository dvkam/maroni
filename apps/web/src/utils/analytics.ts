import type * as Auth from "@maroni/social-auth";
import { getLogger } from "@maroni/utils";

interface EventProps {
  eventName: AnalyticsEvent;
  params: Record<string, string | number | undefined>;
}

enum AnalyticsEvent {
  BUTTON_CLICK = "button_click",
  CONNECT_SUCCESS = "connect_success",
}

const trackEvent = ({ eventName, params }: EventProps) => {
  getLogger().trackEvent?.(eventName, {
    ...params,
    surface: "web",
  });
};

export const trackSocialLoginButtonClick = (section: string, idp: Auth.IDP) => {
  trackEvent({
    eventName: AnalyticsEvent.BUTTON_CLICK,
    params: {
      section,
      action: "social_login",
      idp,
    },
  });
};

export const trackButtonClick = (section: string, action: string) => {
  trackEvent({
    eventName: AnalyticsEvent.BUTTON_CLICK,
    params: {
      section,
      action,
    },
  });
};

export const trackSuccessfulConnection = (section: string, connectionType: string) => {
  trackEvent({
    eventName: AnalyticsEvent.CONNECT_SUCCESS,
    params: {
      section,
      connectionType,
    },
  });
};

export const trackSuccessfulSocialConnection = (section: string, idp: Auth.IDP) => {
  trackEvent({
    eventName: AnalyticsEvent.CONNECT_SUCCESS,
    params: {
      section,
      connectionType: "social",
      idp,
    },
  });
};

export const trackOnboardingEvent = (action: string) => {
  trackButtonClick("onboarding", action);
};

export const trackSendEvent = (assetType: string) => {
  trackButtonClick("send_flow", `send_${assetType}`);
};

export const trackBeaconEvent = (action: string) => {
  trackButtonClick("beacon", action);
};

export const trackAccountEvent = (action: string) => {
  trackButtonClick("account_management", action);
};
