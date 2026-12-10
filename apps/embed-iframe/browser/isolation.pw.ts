import { type BrowserContext, type Frame, type Page, expect, test } from "@playwright/test";

import type { ReceivedMessage } from "./host/main";
import { GHOSTNET_BUILD, GHOSTNET_VERCEL_JSON, MAINNET_BUILD, MAINNET_VERCEL_JSON } from "./paths";
import { type Site, readVercelHeaders, startSite, withoutDirective } from "./servers";

const USER_DATA = {
  pk: "edpkTestPublicKeyForBrowserIsolationChecks",
  pkh: "tz1BrowserIsolationTestAddress00000000",
  typeOfLogin: "google",
  id: "user@example.test",
  emailAddress: "user@example.test",
};
const USER_DATA_KEY = "maroni-embed-user-data";
const HOST_PAGE = "/__test/host/index.html";
const BLANK_PAGE = "/__test/blank.html";
// Long enough for a message that is going to arrive to arrive; the positive controls in each test
// show the same path delivering within this time.
const SETTLE_MS = 1_000;

let wallet: Site; // testnet build, testnet CSP
let walletMainnet: Site; // mainnet build, mainnet CSP (with frame-ancestors)
let walletMainnetInner: Site; // mainnet build, mainnet CSP without frame-ancestors: the JS layer alone
let dapp: Site;
let attacker: Site;
let opener: Site;
let oauth: Site;

test.beforeAll(async () => {
  const ghostnetHeaders = readVercelHeaders(GHOSTNET_VERCEL_JSON);
  const mainnetHeaders = readVercelHeaders(MAINNET_VERCEL_JSON);
  wallet = await startSite({
    hostname: "localhost",
    root: GHOSTNET_BUILD,
    headers: ghostnetHeaders,
  });
  walletMainnet = await startSite({
    hostname: "localhost",
    root: MAINNET_BUILD,
    headers: mainnetHeaders,
  });
  walletMainnetInner = await startSite({
    hostname: "localhost",
    root: MAINNET_BUILD,
    headers: withoutDirective(mainnetHeaders, "frame-ancestors"),
  });
  dapp = await startSite({ hostname: "dapp.localhost" });
  attacker = await startSite({ hostname: "attacker.localhost" });
  opener = await startSite({ hostname: "opener.localhost" });
  oauth = await startSite({ hostname: "oauth.localhost", oauthAllowedOrigins: [opener.origin] });
});

test.afterAll(async () => {
  for (const site of [wallet, walletMainnet, walletMainnetInner, dapp, attacker, opener, oauth]) {
    await site?.close();
  }
});

// Nothing in these tests may leave the machine: fonts and any other third-party request fail.
test.beforeEach(async ({ context }) => {
  await context.route(
    url => url.hostname !== "localhost" && !url.hostname.endsWith(".localhost"),
    route => route.abort()
  );
});

// Simulates a user who signed in while the wallet iframe was embedded by `topOrigin`: the stored
// login exists only in the storage partition of that top-level site.
const seedLogin = (context: BrowserContext, topOrigin: string) =>
  context.addInitScript(
    ({ walletOrigins, top, key, value }) => {
      const ancestors = location.ancestorOrigins;
      if (walletOrigins.includes(location.origin) && ancestors[ancestors.length - 1] === top) {
        localStorage.setItem(key, value);
      }
    },
    {
      walletOrigins: [wallet.origin, walletMainnet.origin, walletMainnetInner.origin],
      top: topOrigin,
      key: USER_DATA_KEY,
      value: JSON.stringify(USER_DATA),
    }
  );

const openHost = async (page: Page, site: Site) => {
  await page.goto(site.url(HOST_PAGE));
  await page.waitForFunction(() => window.host !== undefined);
};

const messagesFrom = async (page: Page, origin: string) => {
  const received: ReceivedMessage[] = await page.evaluate(() => window.host.received);
  return received
    .filter(message => message.origin === origin)
    .map(message => JSON.parse(String(message.data)) as Record<string, unknown>);
};

const carriesUserData = (message: unknown) => JSON.stringify(message).includes(USER_DATA.pkh);

const frameOf = (page: Page, site: Site): Frame => {
  const frame = page.frames().find(candidate => candidate.url().startsWith(`${site.origin}/`));
  if (frame === undefined) {
    throw new Error(`No frame from ${site.origin}`);
  }
  return frame;
};

const storedLogin = (frame: Frame) =>
  frame.evaluate(key => localStorage.getItem(key), USER_DATA_KEY);

test.describe("testnet iframe embedded through @maroni/embed", () => {
  test("user data reaches the host only in config_response, after the handshake", async ({
    context,
    page,
  }) => {
    await seedLogin(context, dapp.origin);
    await openHost(page, dapp);

    const outcome = await page.evaluate(url => window.host.init(url, 15_000), wallet.url("/"));

    expect(outcome).toEqual({ ok: true, user: USER_DATA });
    const fromWallet = await messagesFrom(page, wallet.origin);
    expect(fromWallet[0]).toEqual({ type: "init_complete" });
    expect(fromWallet.filter(carriesUserData).map(message => message["type"])).toEqual([
      "config_response",
    ]);
  });

  test("another site embedding the iframe cannot read a login stored under a dApp", async ({
    context,
    page,
  }) => {
    await seedLogin(context, dapp.origin);
    await openHost(page, dapp);
    expect(await page.evaluate(url => window.host.init(url, 15_000), wallet.url("/"))).toEqual({
      ok: true,
      user: USER_DATA,
    });

    const other = await context.newPage();
    await openHost(other, attacker);
    const outcome = await other.evaluate(url => window.host.init(url, 15_000), wallet.url("/"));

    expect(outcome).toEqual({ ok: true, user: null });
    expect((await messagesFrom(other, wallet.origin)).filter(carriesUserData)).toEqual([]);
  });

  test("forged responses from a third origin do not reach the SDK", async ({ context, page }) => {
    await page.goto(attacker.url(BLANK_PAGE));
    const [dappPage] = await Promise.all([
      context.waitForEvent("page"),
      page.evaluate(url => {
        Object.assign(window, { dapp: window.open(url) });
      }, dapp.url(HOST_PAGE)),
    ]);
    await dappPage.waitForFunction(() => window.host !== undefined);
    expect(await dappPage.evaluate(url => window.host.init(url, 15_000), wallet.url("/"))).toEqual({
      ok: true,
      user: null,
    });
    await dappPage.evaluate(() => window.host.startLogin());

    await page.evaluate(
      forged => {
        const target = (window as unknown as { dapp: Window }).dapp;
        for (let i = 0; i < 3; i++) {
          target.postMessage(JSON.stringify(forged), "*");
        }
      },
      { type: "login_response", ...USER_DATA, pkh: "tz1Forged" }
    );
    await expect.poll(async () => (await messagesFrom(dappPage, attacker.origin)).length).toBe(3);
    await dappPage.waitForTimeout(SETTLE_MS);

    expect(await dappPage.evaluate(() => window.host.loginOutcome())).toBe("pending");
    expect(await dappPage.evaluate(() => window.host.user())).toBeNull();
  });

  test("requests from a third origin are ignored by the wallet iframe", async ({
    context,
    page,
  }) => {
    await seedLogin(context, dapp.origin);
    await page.goto(attacker.url(BLANK_PAGE));
    await page.evaluate(() => {
      Object.assign(window, { got: [] as string[] });
      window.addEventListener("message", event => {
        (window as unknown as { got: string[] }).got.push(event.origin);
      });
    });
    const [dappPage] = await Promise.all([
      context.waitForEvent("page"),
      page.evaluate(url => {
        Object.assign(window, { dapp: window.open(url) });
      }, dapp.url(HOST_PAGE)),
    ]);
    await dappPage.waitForFunction(() => window.host !== undefined);
    expect(await dappPage.evaluate(url => window.host.init(url, 15_000), wallet.url("/"))).toEqual({
      ok: true,
      user: USER_DATA,
    });

    await page.evaluate(
      requests => {
        const walletFrame = (window as unknown as { dapp: Window }).dapp.frames[0]!;
        for (const request of requests) {
          walletFrame.postMessage(JSON.stringify(request), "*");
        }
      },
      [{ type: "logout_request" }, { type: "config_request", config: { network: "ghostnet" } }]
    );
    await page.waitForTimeout(SETTLE_MS);

    expect(await storedLogin(frameOf(dappPage, wallet))).toBe(JSON.stringify(USER_DATA));
    expect(await page.evaluate(() => (window as unknown as { got: string[] }).got)).toEqual([]);
  });
});

test.describe("iframe sandbox set by @maroni/embed", () => {
  const embedWallet = async (page: Page) => {
    await openHost(page, dapp);
    expect(await page.evaluate(url => window.host.init(url, 15_000), wallet.url("/"))).toEqual({
      ok: true,
      user: null,
    });
    return frameOf(page, wallet);
  };

  test("blocks top-level navigation from the iframe", async ({ page }) => {
    const walletFrame = await embedWallet(page);
    const hostUrl = page.url();

    await walletFrame.evaluate(url => {
      try {
        window.top!.location.href = url;
      } catch {
        // Chromium throws or ignores; either way the top page must stay put.
      }
    }, attacker.url("/top-navigation"));
    await page.waitForTimeout(SETTLE_MS);

    expect(page.url()).toBe(hostUrl);
    expect(attacker.requests).not.toContain("GET /top-navigation");
  });

  test("blocks form submission from the iframe", async ({ page }) => {
    const walletFrame = await embedWallet(page);

    await walletFrame.evaluate(url => {
      const form = document.createElement("form");
      form.method = "POST";
      form.action = url;
      document.body.append(form);
      form.submit();
    }, attacker.url("/form-submission"));
    await page.waitForTimeout(SETTLE_MS);

    expect(attacker.requests).not.toContain("POST /form-submission");
  });

  test("blocks alert and confirm dialogs from the iframe", async ({ page }) => {
    const walletFrame = await embedWallet(page);
    const dialogs: string[] = [];
    page.on("dialog", dialog => {
      dialogs.push(dialog.type());
      void dialog.dismiss();
    });

    await walletFrame.evaluate(() => {
      alert("from the iframe");
      confirm("from the iframe");
    });

    expect(dialogs).toEqual([]);
  });
});

for (const [name, site] of [
  ["testnet", () => wallet],
  ["mainnet", () => walletMainnet],
] as const) {
  test(`${name} CSP runs same-origin scripts only`, async ({ page }) => {
    const target = site();
    await page.goto(target.url("/"));

    const result = await page.evaluate(async evilUrl => {
      const load = (src: string) =>
        new Promise<string>(resolve => {
          const script = document.createElement("script");
          script.src = src;
          script.onload = () => resolve("loaded");
          script.onerror = () => resolve("blocked");
          document.head.append(script);
        });
      const sameOrigin = await load("/__test/probe.js");
      const crossOrigin = await load(evilUrl);
      const inline = document.createElement("script");
      inline.textContent = "window.__inlineRan = true;";
      document.head.append(inline);
      await new Promise(resolve => setTimeout(resolve, 100));
      const flags = window as unknown as Record<string, unknown>;
      return {
        sameOrigin,
        crossOrigin,
        probeRan: flags["__probeRan"] === true,
        evilRan: flags["__evilRan"] === true,
        inlineRan: flags["__inlineRan"] === true,
      };
    }, attacker.url("/__test/evil.js"));

    expect(result).toEqual({
      sameOrigin: "loaded",
      crossOrigin: "blocked",
      probeRan: true,
      evilRan: false,
      inlineRan: false,
    });
    expect(attacker.requests).not.toContain("GET /__test/evil.js");
  });
}

test.describe("mainnet iframe", () => {
  test("frame-ancestors stops sites outside the permissions list from framing it", async ({
    context,
    page,
  }) => {
    const documentLoads = () =>
      walletMainnet.requests.filter(request => request === "GET /").length;
    const loadsBefore = documentLoads();
    await openHost(page, dapp);
    const blocked = await page.evaluate(
      url => window.host.init(url, 3_000),
      walletMainnet.url("/")
    );

    // Control: the same page served from the iframe's own origin ('self') may frame it, gets
    // init_complete, and is then refused by the permissions check.
    const self = await context.newPage();
    await openHost(self, walletMainnet);
    const framed = await self.evaluate(
      url => window.host.init(url, 15_000),
      walletMainnet.url("/")
    );

    // Both documents were served; the browser refused to render the first one in the frame.
    expect(documentLoads() - loadsBefore).toBe(2);
    expect(blocked).toEqual({ ok: false, error: "Wait for init_complete has timed out" });
    expect(framed).toMatchObject({ ok: false, error: expect.stringMatching(/^no_permissions/) });
  });

  test("answers an unlisted origin only with no_permissions, even for a ghostnet config", async ({
    context,
    page,
  }) => {
    await seedLogin(context, dapp.origin);
    await openHost(page, dapp);

    const outcome = await page.evaluate(
      url => window.host.init(url, 15_000),
      walletMainnetInner.url("/")
    );
    const raw = await page.evaluate(
      ({ url, requests, waitMs }) => window.host.rawChannel(url, requests, waitMs),
      {
        url: walletMainnetInner.url("/"),
        waitMs: SETTLE_MS,
        requests: [
          { type: "config_request", config: { network: "ghostnet" } },
          { type: "login_request" },
          { type: "logout_request" },
        ],
      }
    );

    expect(outcome).toMatchObject({ ok: false, error: expect.stringMatching(/^no_permissions/) });
    expect(raw.map(message => JSON.parse(String(message)))).toEqual([
      { type: "init_complete" },
      ...["config_response", "login_response", "logout_response"].map(type => ({
        type,
        error: "no_permissions",
        errorMessage: "No permissions found for given origin",
      })),
    ]);
    expect((await messagesFrom(page, walletMainnetInner.origin)).filter(carriesUserData)).toEqual(
      []
    );
    expect(await storedLogin(frameOf(page, walletMainnetInner))).toBe(JSON.stringify(USER_DATA));
  });
});

test("OAuth redirect page posts tokens only to an allowlisted opener", async ({ context }) => {
  const openRedirect = async (from: Site, claimedOrigin: string) => {
    const page = await context.newPage();
    await page.goto(from.url(BLANK_PAGE));
    await page.evaluate(
      ({ redirectUrl, claimed }) => {
        Object.assign(window, { got: [] as unknown[] });
        window.addEventListener("message", event => {
          (window as unknown as { got: unknown[] }).got.push({
            origin: event.origin,
            data: event.data,
          });
        });
        const state = btoa(
          JSON.stringify({ instanceId: "pw", typeOfLogin: "google", redirectToOpener: claimed })
        )
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");
        const hash = `state=${encodeURIComponent(encodeURIComponent(state))}&id_token=SECRET-ID-TOKEN`;
        window.open(`${redirectUrl}#${hash}`);
      },
      { redirectUrl: oauth.url("/redirect.html"), claimed: claimedOrigin }
    );
    return page;
  };
  const got = (page: Page) => page.evaluate(() => (window as unknown as { got: unknown[] }).got);

  const unlisted = await openRedirect(attacker, attacker.origin);
  const spoofed = await openRedirect(attacker, opener.origin);
  const allowed = await openRedirect(opener, opener.origin);

  await expect.poll(() => got(allowed)).toHaveLength(1);
  expect(await got(allowed)).toMatchObject([
    {
      origin: oauth.origin,
      data: { data: { hashParams: { id_token: "SECRET-ID-TOKEN" } } },
    },
  ]);
  await allowed.waitForTimeout(SETTLE_MS);
  expect(oauth.requests.filter(request => request === "GET /redirect.html").length).toBe(3);
  expect(await got(unlisted)).toEqual([]);
  expect(await got(spoofed)).toEqual([]);
});
