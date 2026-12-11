import { useToast } from "@maroni/components/ui";
import { parseTorusRedirectParams } from "@maroni/social-auth";
import { useAddPeer } from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { useEffect, useRef } from "react";

import { store } from "./store";

export const useDeeplinkHandler = () => {
  const toast = useToast();
  const addPeer = useAddPeer();

  const addPeerRef = useRef(addPeer);
  const toastRef = useRef(toast);

  const handleDeepLink = (rawUrl: string) => {
    // on Windows we have /// instead of // like on other platforms
    const url = rawUrl.replace(":///", "://");

    if (url.startsWith("umami://auth/") || url.startsWith("maroni://auth/")) {
      // Deeplink handler for GoogleAuth
      const params = parseTorusRedirectParams(url);
      // we simulate the default toruslabs/CustomAuth flow
      // that's how it works https://github.com/torusresearch/CustomAuth/blob/master/serviceworker/redirect.html
      // so the deeplink is just a bridge between Google's redirect and the CustomAuth code
      window.postMessage(params);
    } else if (
      url.startsWith("umami://?type=tzip10&data=") ||
      url.startsWith("maroni://?type=tzip10&data=")
    ) {
      if (isEtherlinkMichelson(store.getState().networks.current)) {
        toastRef.current({
          description: "dApp connections are unavailable on Etherlink Michelson.",
        });
        return;
      }
      // Deeplink handler for beacon
      const params: URLSearchParams = new URL(url).searchParams;
      const payload = params.get("data");
      if (payload) {
        void addPeerRef.current(payload);
      } else {
        toastRef.current({
          title: "Linkhandler",
          description: "Data Payload missing",
        });
      }
    } else {
      toastRef.current({
        title: "Linkhandler",
        description: "Unsupported link type",
      });
    }
  };

  useEffect(() => {
    const electronAPI = (window as { electronAPI?: Window["electronAPI"] }).electronAPI;
    if (electronAPI) {
      // The preload script hands the listener the link alone. Registering returns nothing, so the
      // listener cannot be removed from here.
      electronAPI.onDeeplink(handleDeepLink);
    }

    return () => {
      // TODO cleanup deeplink listener
    };
  }, []);
};
