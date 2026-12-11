import { type BrowserContextOptions, test as base } from "@playwright/test";

import {
  GALLERY_APPS,
  type GalleryApp,
  type GalleryAppName,
  type GallerySize,
  WEB_WIDE,
  galleryOrigin,
} from "./apps";
import { MAINNET_RPC_HOST, mainnetResponders } from "../src/mainnet";
import { NODE_ANSWERS, nodePreparingTransfers } from "../src/mainnetNode";
import { NetworkGuard, type Responder, json } from "../src/network";

export { expect } from "@playwright/test";

// A square in a colour of its own for every picture a screen asks for (token icons, NFT art),
// so that a grid of thousands of NFTs shows where each tile is without any network.
const placeholderArt: Responder = url => {
  let hue = 0;
  for (const char of url.pathname) {
    hue = (hue * 31 + char.charCodeAt(0)) % 360;
  }
  return {
    fixture: "gallery: placeholder art",
    contentType: "image/svg+xml",
    body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="hsl(${hue} 55% 55%)"/><circle cx="4" cy="4" r="2" fill="hsl(${hue} 70% 85%)"/></svg>`,
  };
};

// The hosts the fixture tokens and NFTs take their pictures from, and TzKT's token avatars.
const ART_HOSTS = ["ipfs.io", "assets.objkt.media", "services.tzkt.io"];

// The web app's fonts.css loads the non-Latin parts of Inter from Google Fonts, for text such as
// a site name with a Cyrillic letter. The gallery has no network: the font is not found, and the
// browser falls back to the next font, as it does offline.
const FONT_HOST = "fonts.gstatic.com";
const noFont: Responder = () => ({ fixture: "gallery: no Google Fonts", status: 404, body: "" });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// The tez a transfer moves, as the node lists it in the balance updates of its result: out of
// the sender's account and into the recipient's.
const tezMoved = (content: Record<string, unknown>) => {
  const { source, destination, amount } = content;
  return typeof amount === "string" && amount !== "0"
    ? [
        { kind: "contract", contract: source, change: `-${amount}`, origin: "block" },
        { kind: "contract", contract: destination, change: amount, origin: "block" },
      ]
    : [];
};

const withBalanceUpdates = (content: unknown) => {
  if (!isRecord(content) || !isRecord(content["metadata"])) {
    return content;
  }
  const { metadata } = content;
  const result = metadata["operation_result"];
  return {
    ...content,
    metadata: {
      ...metadata,
      operation_result: isRecord(result)
        ? { ...result, balance_updates: tezMoved(content) }
        : result,
    },
  };
};

/**
 * The flow suite's node preparing and simulating operations of the first account, with the
 * balance updates a node adds to a simulated transfer, which the sign pages' check reads.
 */
const nodeSimulatingTransfers: Responder = (url, request, body) => {
  const answer = nodePreparingTransfers()(url, request, body);
  if (answer?.fixture !== NODE_ANSWERS.simulation) {
    return answer;
  }
  // An answer's body is text or bytes; the simulation's is JSON either way.
  const text = typeof answer.body === "string" ? answer.body : answer.body.toString("utf8");
  const simulated: unknown = JSON.parse(text);
  const contents = isRecord(simulated) ? simulated["contents"] : undefined;
  // The simulation's other parts, such as its status or a delay, stay as they were.
  return {
    ...answer,
    ...json("gallery: simulation with balance updates", {
      contents: Array.isArray(contents) ? contents.map(withBalanceUpdates) : contents,
    }),
  };
};

/**
 * The suite's answers for mainnet, the node preparing and simulating operations of the fixture
 * wallet's first account, and placeholder art for the pictures.
 */
export const galleryResponders = (): ReadonlyMap<string, Responder> => {
  const responders = new Map(mainnetResponders());
  const rpc = responders.get(MAINNET_RPC_HOST);
  responders.set(
    MAINNET_RPC_HOST,
    (url, request, body) => rpc?.(url, request, body) ?? nodeSimulatingTransfers(url, request, body)
  );
  for (const host of ART_HOSTS) {
    responders.set(host, placeholderArt);
  }
  responders.set(FONT_HOST, noFont);
  return responders;
};

/** The browser context of a size: the projects use it, and so do the recordings. */
export const contextOptions = (size: GallerySize): BrowserContextOptions => ({
  viewport: { width: size.width, height: size.height },
  deviceScaleFactor: size.isPhone ? 2 : 1,
  isMobile: size.isPhone,
  hasTouch: size.isPhone,
  locale: "en-US",
  timezoneId: "UTC",
  // Requests a service worker makes would bypass the routes of the network guard.
  serviceWorkers: "block",
});

/** Installs the network guard on a context; `verify` fails the test on anything it refused. */
export const guardContext = async (
  context: Parameters<NetworkGuard["install"]>[0],
  app: GalleryApp
) => {
  const guard = new NetworkGuard(galleryOrigin(app), galleryResponders());
  await guard.install(context);
  return guard;
};

/**
 * Playwright's `test` for the gallery, with the flow suite's network guard on: every request to
 * the network is answered by the suite's fixtures or fails the test, as in the flows. The project
 * says which app's gallery it captures and at which size.
 */
export const test = base.extend<
  { network: NetworkGuard },
  { galleryAppName: GalleryAppName; gallerySize: GallerySize; galleryApp: GalleryApp }
>({
  galleryAppName: ["web", { option: true, scope: "worker" }],
  gallerySize: [WEB_WIDE, { option: true, scope: "worker" }],
  galleryApp: [
    async ({ galleryAppName }, use) => use(GALLERY_APPS[galleryAppName]),
    { scope: "worker" },
  ],
  network: [
    async ({ context, galleryApp }, use, testInfo) => {
      const guard = await guardContext(context, galleryApp);
      await use(guard);
      await testInfo.attach("network.json", {
        body: JSON.stringify({ answered: guard.answered(), refused: guard.refused() }, null, 2),
        contentType: "application/json",
      });
      guard.verify();
    },
    { auto: true },
  ],
});
