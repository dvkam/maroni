import type { RequestMessage } from "./protocol";

const IFRAME_TAG = "iframe";
const IFRAME_ID = "maroni-embed-iframe";
const IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

const LOCAL_DEV_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const resolveIframeOrigin = (iframeUrl: string): string => {
  const url = new URL(iframeUrl);
  if (url.username !== "" || url.password !== "") {
    throw new Error("Maroni iframeUrl must not contain credentials.");
  }
  if (url.protocol === "https:") {
    return url.origin;
  }
  if (url.protocol === "http:" && LOCAL_DEV_HOSTNAMES.has(url.hostname)) {
    return url.origin;
  }
  throw new Error("Maroni iframeUrl must use https (or http on localhost for local development).");
};

export class MaroniIframe {
  private iframe: HTMLIFrameElement | null = null;
  private origin = "";

  get isInitialized(): boolean {
    return this.iframe !== null;
  }

  get targetOrigin(): string {
    return this.origin;
  }

  get contentWindow(): Window | null {
    return this.iframe?.contentWindow ?? null;
  }

  init(iframeParent: HTMLElement, iframeUrl: string): void {
    if (this.iframe !== null) {
      throw new Error("Maroni iframe is already initialized.");
    }

    const origin = resolveIframeOrigin(iframeUrl);
    const iframe = iframeParent.ownerDocument.createElement(IFRAME_TAG);
    iframe.setAttribute("sandbox", IFRAME_SANDBOX);
    iframe.src = iframeUrl;
    iframe.id = IFRAME_ID;
    iframe.style.position = "fixed";
    iframe.style.top = "0px";
    iframe.style.left = "0px";
    iframe.style.borderRadius = "0px";
    iframe.style.border = "0";
    iframe.style.zIndex = "99999";
    iframe.style.background = "transparent";

    this.iframe = iframe;
    this.origin = origin;
    this.hide();
    iframeParent.appendChild(iframe);
  }

  destroy(): void {
    if (this.iframe !== null) {
      this.iframe.remove();
      this.iframe = null;
    }
    this.origin = "";
  }

  show(): void {
    if (this.iframe !== null) {
      this.iframe.style.width = "100%";
      this.iframe.style.height = "100%";
      this.iframe.style.display = "block";
    }
  }

  hide(): void {
    if (this.iframe !== null) {
      this.iframe.style.width = "0";
      this.iframe.style.height = "0";
      this.iframe.style.display = "none";
    }
  }

  postRequest(message: RequestMessage): void {
    if (this.iframe === null || this.origin === "") {
      throw new Error("Maroni iframe is not initialized.");
    }
    const targetWindow = this.iframe.contentWindow;
    if (targetWindow === null) {
      throw new Error("Maroni iframe window is not available.");
    }
    targetWindow.postMessage(JSON.stringify(message), this.origin);
  }
}
