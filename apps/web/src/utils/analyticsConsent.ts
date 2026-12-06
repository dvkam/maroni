export const ANALYTICS_CONSENT_KEY = "umami.analyticsConsent";

export const getAnalyticsConsent = () => localStorage.getItem(ANALYTICS_CONSENT_KEY);
export const hasAnalyticsConsent = () => getAnalyticsConsent() === "allowed";

export const setAnalyticsConsent = (allowed: boolean) => {
  localStorage.setItem(ANALYTICS_CONSENT_KEY, allowed ? "allowed" : "declined");
};
