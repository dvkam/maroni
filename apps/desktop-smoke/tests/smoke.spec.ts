import { randomUUID } from "node:crypto";

import { type Page } from "@playwright/test";

import {
  appOriginOf,
  decideWindowOpen,
  isNavigationAllowed,
  schemeForLog,
} from "../../desktop/public/navigationPolicy.js";
import { updateFeedHost } from "../src/platform";
import { expect, test } from "../src/test";

// The bridge as src/global.d.ts declares it. This only compiles while it names exactly the
// functions declared there, so the test below follows the declaration.
const DECLARED_BRIDGE = {
  clipboardClear: "function",
  clipboardWriteText: "function",
  getBackupData: "function",
  installAppUpdateAndQuit: "function",
  onAppUpdateAnnounced: "function",
  onAppUpdateDownloaded: "function",
  onDeeplink: "function",
} satisfies Record<keyof Window["electronAPI"], "function">;

// A name that never resolves, so even a navigation that got past every block would load nothing.
const ELSEWHERE = "https://example.invalid/maroni-desktop-smoke";

const welcomeHeading = (page: Page) => page.getByRole("heading", { name: "Welcome to Maroni" });

// The main process logs a refused navigation or window.open with the URL's scheme only.
const navigationRefusal = (url: string) => `Blocked navigation to a ${schemeForLog(url)} URL`;
const windowOpenRefusal = (url: string) => `Blocked window.open to a ${schemeForLog(url)} URL`;

// Navigating from inside page.evaluate would race the evaluation's own result against the
// navigation, so the page navigates right after the evaluation has returned.
const navigateFromPage = async (page: Page, url: string) => {
  await page.evaluate(target => {
    setTimeout(() => {
      window.location.href = target;
    }, 0);
  }, url);
};

// When the main process cancels a navigation in will-navigate, Playwright is not told that the
// navigation it saw start has ended, so locators keep "waiting for navigation to finish" although
// the window still shows the app. A reload, which will-navigate does not see, is a navigation
// that finishes, and leaves the window usable for the tests after this one.
const reloadAfterRefusedNavigation = async (page: Page) => {
  await page.reload({ timeout: 30_000 });
};

test("starts with one window that shows the welcome screen of a fresh profile", async ({
  desktop,
}) => {
  const { page, context } = desktop;
  await expect(
    welcomeHeading(page),
    "The window does not show the welcome screen of a fresh profile"
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Get started" })).toBeVisible();
  await expect
    .poll(async () => page.evaluate(() => document.visibilityState), {
      message: "The main process never showed the window",
    })
    .toBe("visible");
  expect(
    context.pages().map(opened => opened.url()),
    "The app opened more or fewer than one window"
  ).toHaveLength(1);

  // The suite attached to a page that had already loaded. Reloading it runs the page's whole
  // start again while the suite watches, so an uncaught error during startup fails this test.
  await page.reload();
  await expect(
    welcomeHeading(page),
    "The welcome screen did not come back after a reload"
  ).toBeVisible({ timeout: 60_000 });
});

test("keeps its data in a temporary profile of its own", async ({ desktop }) => {
  await expect
    .poll(() => desktop.mainLogFiles().length, {
      message: `The main process wrote no log file into the run's temporary folder ${desktop.root}, so its data folder is somewhere else`,
    })
    .toBe(1);
});

test("lets nothing reach the network", async ({ desktop }) => {
  // The packaged app checks for updates as soon as it starts. That check comes from the main
  // process, through its own Electron session, so it shows whether the block covers that too.
  const feedHost = updateFeedHost(desktop.location);
  if (feedHost === undefined) {
    test.skip(true, "The packaged app has no update feed to check");
    return;
  }
  const isFeedRequest = (attempt: string) =>
    attempt === `CONNECT ${feedHost}:443` || attempt.endsWith(`.${feedHost}:443`);
  await expect
    .poll(() => desktop.proxy.attempts().some(isFeedRequest), {
      message: `The update check never reached the refusing proxy. If the attached main-process log says "Checking for update", the main process got around the proxy (on to ${feedHost}, or its name lookup failed); if not, the updater did not run.`,
      timeout: 30_000,
    })
    .toBe(true);
  expect(desktop.leakedRequests(), "A request from the page got a response").toEqual([]);
});

test("serves the window from the origin the navigation policy allows", async ({ desktop }) => {
  // Expected to fail, because of the product: electron.js builds the packaged app's URL with
  // url.format({ pathname: "assets/index.html", protocol: "app:", slashes: true }), which is
  // app:///assets/index.html. navigationPolicy.js parses that with an empty host, so the main
  // process takes "app://" as the app's origin, while Chromium loads the page as
  // app://assets/index.html, origin app://assets. isNavigationAllowed therefore refuses every
  // navigation inside the packaged app, and the main process logs "Blocked navigation to a app:
  // URL". Make this a normal test again once the main process takes app://assets as the origin;
  // until then Playwright turns it red as soon as it passes.
  test.fail();
  const { page } = desktop;
  await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
  const { href, origin, secure } = await page.evaluate(() => ({
    href: window.location.href,
    origin: window.location.origin,
    secure: window.isSecureContext,
  }));
  // The main process compares origins in the form appOriginOf gives them. The browser has to
  // spell the page's origin the same way, or every origin check in the main process refuses it.
  expect(
    origin,
    `The page at ${href} has the origin ${origin}, but the navigation policy expects ${appOriginOf(href)}`
  ).toBe(appOriginOf(href));
  expect(secure, `The page at ${href} is not a secure context`).toBe(true);

  // A navigation inside the app's origin passes will-navigate and loads. That shows whether the
  // main process takes the page's own origin as the app's, which the page cannot read directly.
  const inside = new URL("index.html?smoke-navigation#/welcome", href).href;
  expect(isNavigationAllowed(inside, appOriginOf(href))).toBe(true);
  await navigateFromPage(page, inside);
  const outcome = () => {
    if (desktop.mainLog().includes(navigationRefusal(inside))) {
      return "refused";
    }
    return new URL(page.url()).searchParams.has("smoke-navigation") ? "loaded" : "pending";
  };
  await expect
    .poll(outcome, {
      message: `The navigation to ${inside} neither loaded nor was refused`,
      timeout: 30_000,
    })
    .not.toBe("pending");
  const result = outcome();
  if (result !== "loaded") {
    await reloadAfterRefusedNavigation(page);
  }
  expect(
    result,
    `The main process refused ${inside}, a page of the app's own origin: "${navigationRefusal(inside)}"`
  ).toBe("loaded");
  await expect(welcomeHeading(page), `The app did not show ${inside}`).toBeVisible({
    timeout: 60_000,
  });
});

test("exposes exactly the bridge functions global.d.ts declares", async ({ desktop }) => {
  const { page } = desktop;
  const exposed = await page.evaluate(() =>
    Object.fromEntries(
      Object.entries(window.electronAPI).map(([name, value]) => [name, typeof value])
    )
  );
  expect(exposed, "window.electronAPI differs from src/global.d.ts").toEqual(DECLARED_BRIDGE);
  // The renderer is sandboxed and isolated: the page gets the bridge, never Node's require.
  const hasRequire = await page.evaluate(() => "require" in window);
  expect(hasRequire, "The page can reach Node.js through require").toBe(false);
});

test("reads no backup data on a fresh profile", async ({ desktop }) => {
  const backup = await desktop.page.evaluate(
    async () => (await window.electronAPI.getBackupData()) ?? "nothing"
  );
  expect(backup, "getBackupData found backup data in a fresh profile").toBe("nothing");
});

test("writes text to the clipboard and clears it through the main process", async ({ desktop }) => {
  const { page } = desktop;
  const text = `maroni-desktop-smoke ${randomUUID()}`;
  // Read back by the page: the main process's clipboard is the system's, which the page reads.
  const clipboard = async () =>
    page.evaluate(async () =>
      navigator.clipboard.readText().catch((error: unknown) => `(unreadable: ${String(error)})`)
    );

  await page.evaluate(value => {
    window.electronAPI.clipboardWriteText(value);
  }, text);
  await expect
    .poll(clipboard, { message: "clipboardWriteText did not put the text on the clipboard" })
    .toBe(text);

  await page.evaluate(() => {
    window.electronAPI.clipboardClear();
  });
  await expect.poll(clipboard, { message: "clipboardClear did not empty the clipboard" }).toBe("");
});

test("lets the page register for update and link notices", async ({ desktop }) => {
  // Registering for downloaded updates also tells the main process that the page listens. Nothing
  // is offered on a fresh run, so nothing arrives; the check is that neither side fails.
  await desktop.page.evaluate(() => {
    window.electronAPI.onAppUpdateDownloaded(() => {});
    window.electronAPI.onAppUpdateAnnounced(() => {});
    window.electronAPI.onDeeplink(() => {});
  });
  await expect(welcomeHeading(desktop.page)).toBeVisible();
});

test("refuses to navigate the window to another origin", async ({ desktop }) => {
  const { page } = desktop;
  await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
  const before = page.url();
  expect(isNavigationAllowed(ELSEWHERE, appOriginOf(before))).toBe(false);
  // Marks the document, to tell afterwards that the window still shows this very document.
  const marker = randomUUID();
  await page.evaluate(value => {
    document.documentElement.dataset["smokeDocument"] = value;
  }, marker);

  await navigateFromPage(page, ELSEWHERE);
  await expect
    .poll(() => desktop.mainLog(), {
      message: `The main process did not log "${navigationRefusal(ELSEWHERE)}"`,
    })
    .toContain(navigationRefusal(ELSEWHERE));
  expect(page.url(), "The window left the app").toBe(before);
  // Read with evaluate rather than a locator: see reloadAfterRefusedNavigation.
  const shown = await page.evaluate(() => document.documentElement.dataset["smokeDocument"]);
  expect(shown, "The window no longer shows the document it showed before").toBe(marker);
  const host = new URL(ELSEWHERE).host;
  expect(
    [...desktop.externalRequests(), ...desktop.proxy.attempts()].filter(request =>
      request.includes(host)
    ),
    "The navigation was requested, so only the network block stopped it, not the main process"
  ).toEqual([]);

  await reloadAfterRefusedNavigation(page);
  await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
});

test("hands a link for a new window to the system and opens no window", async ({ desktop }) => {
  const { page, context } = desktop;
  test.skip(
    desktop.openedExternally() === undefined,
    "The suite has no stand-in for the system's link opener on this platform"
  );
  await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
  const before = page.url();
  // The policy hands https links to the system and drops everything else, plain http included.
  const dropped = "http://example.invalid/maroni-desktop-smoke";
  const expected = decideWindowOpen(ELSEWHERE).openExternal;
  expect(expected).not.toBeNull();
  expect(decideWindowOpen(dropped).openExternal).toBeNull();

  await page.evaluate(
    ({ external, other }) => {
      window.open(external, "_blank");
      window.open(other, "_blank");
    },
    { external: ELSEWHERE, other: dropped }
  );
  await expect
    .poll(() => desktop.mainLog(), {
      message: `The main process did not log "${windowOpenRefusal(dropped)}"`,
    })
    .toContain(windowOpenRefusal(dropped));
  await expect
    .poll(() => desktop.openedExternally(), {
      message: "The main process did not hand the https link, and only that, to xdg-open",
    })
    .toEqual([expected]);
  expect(context.pages(), "window.open opened a window in the app").toHaveLength(1);
  expect(page.url(), "The window left the app").toBe(before);
});
