// A dApp page for the browser tests. It drives the real @maroni/embed SDK and records every
// message the window receives, so the tests can see exactly what reached this origin.
import { MaroniEmbed, type UserData } from "@maroni/embed";

export interface ReceivedMessage {
  origin: string;
  data: unknown;
}

export type Outcome = { ok: true; user: UserData | null } | { ok: false; error: string };

export interface HostFixture {
  received: ReceivedMessage[];
  init: (iframeUrl: string, timeoutMs: number) => Promise<Outcome>;
  startLogin: () => void;
  loginOutcome: () => Outcome | "pending";
  user: () => UserData | null;
  rawChannel: (iframeUrl: string, requests: unknown[], waitMs: number) => Promise<unknown[]>;
}

declare global {
  interface Window {
    host: HostFixture;
  }
}

const received: ReceivedMessage[] = [];
window.addEventListener("message", event => {
  received.push({ origin: event.origin, data: event.data });
});

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let embed: MaroniEmbed | null = null;
let loginOutcome: Outcome | "pending" = "pending";

window.host = {
  received,
  init: async (iframeUrl, timeoutMs) => {
    embed = new MaroniEmbed();
    try {
      await embed.init({ network: "ghostnet", iframeUrl, timeoutMs });
      return { ok: true, user: embed.user };
    } catch (error) {
      return { ok: false, error: describe(error) };
    }
  },
  startLogin: () => {
    embed!.login().then(
      user => (loginOutcome = { ok: true, user }),
      (error: unknown) => (loginOutcome = { ok: false, error: describe(error) })
    );
  },
  loginOutcome: () => loginOutcome,
  user: () => embed?.user ?? null,
  rawChannel: async (iframeUrl, requests, waitMs) => {
    const iframeOrigin = new URL(iframeUrl).origin;
    const fromIframe: unknown[] = [];
    const iframe = document.createElement("iframe");
    const ready = new Promise<void>(resolve => {
      window.addEventListener("message", event => {
        if (event.origin !== iframeOrigin || event.source !== iframe.contentWindow) {
          return;
        }
        fromIframe.push(event.data);
        resolve();
      });
    });
    iframe.src = iframeUrl;
    document.body.append(iframe);
    await Promise.race([ready, sleep(waitMs)]);
    for (const request of requests) {
      iframe.contentWindow!.postMessage(JSON.stringify(request), iframeOrigin);
    }
    await sleep(waitMs);
    return fromIframe;
  },
};
