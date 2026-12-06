const key = "umami.analyticsConsent";

export const getAnalyticsConsent = () => localStorage.getItem(key);
export const hasAnalyticsConsent = () => getAnalyticsConsent() === "allowed";

export const setAnalyticsConsent = (allowed: boolean) => {
  localStorage.setItem(key, allowed ? "allowed" : "declined");
};
