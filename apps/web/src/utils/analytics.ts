import type * as Auth from "@maroni/social-auth";

import { hasAnalyticsConsent } from "./analyticsConsent";
import { IS_DEV } from "../env";

type TrackingWindow = Window & {
  dataLayer?: IArguments[];
  gtag?: (...args: unknown[]) => void;
};

const trackingWindow: TrackingWindow = window;

export const startGoogleAnalytics = () => {
  if (!hasAnalyticsConsent() || trackingWindow.gtag) {
    return;
  }

  const measurementId = IS_DEV ? "G-GYN15SE904" : "G-82XSMBDYTJ";
  const dataLayer = (trackingWindow.dataLayer ??= []);
  trackingWindow.gtag = function () {
    // eslint-disable-next-line prefer-rest-params -- gtag queues an Arguments object.
    dataLayer.push(arguments);
  };
  trackingWindow.gtag("js", new Date());
  trackingWindow.gtag("config", measurementId);

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.append(script);
};

interface EventProps {
  eventName: GAEvent;
  params: Record<string, string | number | undefined>;
}

enum GAEvent {
  BUTTON_CLICK = "button_click",
  CONNECT_SUCCESS = "connect_success",
}

const trackGAEvent = ({ eventName, params }: EventProps) => {
  if (!hasAnalyticsConsent()) {
    return;
  }
  startGoogleAnalytics();
  trackingWindow.gtag?.("event", eventName, {
    ...params,
    surface: "web",
  });
};

export const trackSocialLoginButtonClick = (section: string, idp: Auth.IDP) => {
  trackGAEvent({
    eventName: GAEvent.BUTTON_CLICK,
    params: {
      section,
      action: "social_login",
      idp,
    },
  });
};

export const trackButtonClick = (section: string, action: string) => {
  trackGAEvent({
    eventName: GAEvent.BUTTON_CLICK,
    params: {
      section,
      action,
    },
  });
};

export const trackSuccessfulConnection = (section: string, connectionType: string) => {
  trackGAEvent({
    eventName: GAEvent.CONNECT_SUCCESS,
    params: {
      section,
      connectionType,
    },
  });
};

export const trackSuccessfulSocialConnection = (section: string, idp: Auth.IDP) => {
  trackGAEvent({
    eventName: GAEvent.CONNECT_SUCCESS,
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
