import { hasAnalyticsConsent } from "./analyticsConsent";
import { HOTJAR_SITE_ID } from "../env";

const loadHotjar = async () => {
  const { default: Hotjar } = await import("@hotjar/browser");
  if (hasAnalyticsConsent()) {
    Hotjar.init(HOTJAR_SITE_ID, 6);
    return Hotjar;
  }
  return undefined;
};

let hotjar: Promise<Awaited<ReturnType<typeof loadHotjar>> | undefined> | undefined;

export const startHotjar = () => {
  if (hasAnalyticsConsent()) {
    hotjar ??= loadHotjar().catch(() => undefined);
    return hotjar;
  }
  return undefined;
};

export default {
  stateChange: (path: string) => {
    void startHotjar()?.then(Hotjar => {
      if (hasAnalyticsConsent()) {
        Hotjar?.stateChange(path);
      }
    });
  },
};
