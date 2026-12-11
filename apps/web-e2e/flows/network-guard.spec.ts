import { type Page } from "@playwright/test";

import { welcomeHeading } from "../src/app";
import { MAINNET_RPC_HOST, PROTOCOL_CONSTANTS, mainnetResponders } from "../src/mainnet";
import { NetworkGuard, json } from "../src/network";
import { APP_ORIGIN } from "../src/origin";
import { expect, test } from "../src/test";

const fetchFromPage = async (page: Page, url: string) =>
  page.evaluate(
    async target =>
      fetch(target).then(
        response => `answered ${response.status}`,
        () => "refused"
      ),
    url
  );

// A JSON POST, as Taquito sends a simulation or an injection: its content type is not
// CORS-safelisted, so Chromium sends a preflight first.
const postJsonFromPage = async (page: Page, url: string, body: unknown) =>
  page.evaluate(
    async ({ target, payload }) =>
      fetch(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then(
        async response => `answered ${response.status} ${await response.text()}`,
        () => "refused"
      ),
    { target: url, payload: body }
  );

const connectFromPage = async (page: Page, url: string) =>
  page.evaluate(
    async target =>
      new Promise<string>(resolve => {
        const socket = new WebSocket(target);
        socket.addEventListener("open", () => resolve("open"));
        socket.addEventListener("close", () => resolve("closed"));
      }),
    url
  );

// The guard of every other test is checked only after the test, so this test runs one of its
// own in a separate browser context and looks at what it recorded. A request the suite does not
// answer must be refused in the page and must make the check that ends every test throw.
test("the network guard refuses and reports what the suite does not answer", async ({
  browser,
}) => {
  const context = await browser.newContext({ baseURL: APP_ORIGIN });
  try {
    const guard = new NetworkGuard(APP_ORIGIN, mainnetResponders());
    await guard.install(context);
    const page = await context.newPage();
    await page.goto("/");
    await expect(welcomeHeading(page)).toBeVisible();
    // The app's own origin is not routed at all, so loading the app records nothing.
    expect(guard.refused()).toEqual([]);
    expect(() => guard.verify()).not.toThrow();

    // An answered request reaches the page, CORS headers included.
    expect(await fetchFromPage(page, "https://api.tzkt.io/v1/quotes/last")).toBe("answered 200");
    expect(await fetchFromPage(page, "https://example.com/")).toBe("refused");
    expect(await fetchFromPage(page, "https://api.mainnet.tzkt.io/v1/head")).toBe("refused");
    expect(await connectFromPage(page, "wss://relay.example.com/")).toBe("closed");

    expect(guard.refused()).toEqual([
      "GET https://example.com/",
      "GET https://api.mainnet.tzkt.io/v1/head",
      "WebSocket wss://relay.example.com/",
    ]);
    expect(() => guard.verify()).toThrow(
      "not answered by the suite: GET https://api.mainnet.tzkt.io/v1/head"
    );
  } finally {
    await context.close();
  }
});

test("answers a test adds come before the suite's, which answer the rest, and see the body", async ({
  browser,
}) => {
  const context = await browser.newContext({ baseURL: APP_ORIGIN });
  try {
    const guard = new NetworkGuard(APP_ORIGIN, mainnetResponders());
    await guard.install(context);
    guard.answer("api.tzkt.io", url =>
      url.pathname === "/v1/quotes/last" ? json("test: another quote", { usd: 2 }) : undefined
    );
    guard.answer(MAINNET_RPC_HOST, (url, request, body) =>
      request.method() === "POST" && url.pathname === "/echo"
        ? json("test: echo", JSON.parse(body ?? "null"))
        : undefined
    );
    const page = await context.newPage();
    await page.goto("/");
    await expect(welcomeHeading(page)).toBeVisible();

    expect(await fetchFromPage(page, "https://api.tzkt.io/v1/quotes/last")).toBe("answered 200");
    expect(await postJsonFromPage(page, `https://${MAINNET_RPC_HOST}/echo`, { to: "node" })).toBe(
      'answered 200 {"to":"node"}'
    );
    expect(
      await fetchFromPage(
        page,
        `https://${MAINNET_RPC_HOST}/chains/main/blocks/head/context/constants`
      )
    ).toBe("answered 200");
    expect(await postJsonFromPage(page, `https://${MAINNET_RPC_HOST}/elsewhere`, {})).toBe(
      "refused"
    );

    // Playwright answers the preflights of the two POSTs itself, so none reaches the guard.
    expect(guard.answered()).toEqual([
      { request: "GET https://api.tzkt.io/v1/quotes/last", fixture: "test: another quote" },
      {
        request: `POST https://${MAINNET_RPC_HOST}/echo`,
        fixture: "test: echo",
        body: '{"to":"node"}',
      },
      {
        request: `GET https://${MAINNET_RPC_HOST}/chains/main/blocks/head/context/constants`,
        fixture: PROTOCOL_CONSTANTS,
      },
    ]);
    expect(guard.refused()).toEqual([`POST https://${MAINNET_RPC_HOST}/elsewhere`]);
  } finally {
    await context.close();
  }
});
