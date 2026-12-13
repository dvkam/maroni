import { randomUUID } from "node:crypto";

import { type Page } from "@playwright/test";

import {
  appOriginOf,
  decideWindowOpen,
  isNavigationAllowed,
  schemeForLog,
} from "../../desktop/public/navigationPolicy.js";
import { type DesktopApp } from "../src/app";
import { platformLimits, updateFeedHost } from "../src/platform";
import { expect, test } from "../src/test";

// What this platform does not let the suite observe; the tests concerned say so in their titles.
const LIMITS = platformLimits();
const limitedBy = (limit: string | undefined) => (limit === undefined ? "" : ` (${limit})`);

// Tested when it and Declared each accept the other, parameter and return types included, and
// never otherwise.
type Matching<Declared, Tested extends Declared> = [Declared] extends [Tested] ? Tested : never;

// The bridge as the checks below call it: listeners return nothing and get only the message's
// values; the clipboard write and the update install report a failure by rejecting.
type TestedBridge = Matching<
  Window["electronAPI"],
  {
    clipboardClear: () => void;
    clipboardWriteText: (text: string) => Promise<void>;
    installAppUpdateAndQuit: () => Promise<void>;
    onAppUpdateAnnounced: (
      callback: (update: { version: string; releasePage: string }) => void
    ) => void;
    onAppUpdateDownloaded: (callback: () => void) => void;
    onDeeplink: (callback: (url: string) => void) => void;
    onLockRequested: (callback: () => void) => void;
    saveReportAsPdf: (
      suggestedName: string
    ) => Promise<
      { status: "saved"; filename: string } | { status: "cancelled" } | { status: "failed" }
    >;
    wipeLocalData: () => Promise<{ status: "wiped" } | { status: "incomplete" }>;
  }
>;

// A mapped type over never is never, so nothing satisfies it once TestedBridge is never.
type FunctionNames<Bridge> = { [Name in keyof Bridge]: "function" };

// The bridge as src/global.d.ts declares it. This only compiles while TestedBridge matches the
// declaration there, signatures included, so the tests below follow the declaration.
const DECLARED_BRIDGE = {
  clipboardClear: "function",
  clipboardWriteText: "function",
  installAppUpdateAndQuit: "function",
  onAppUpdateAnnounced: "function",
  onAppUpdateDownloaded: "function",
  onDeeplink: "function",
  onLockRequested: "function",
  saveReportAsPdf: "function",
  wipeLocalData: "function",
} satisfies FunctionNames<TestedBridge>;

// A name that never resolves, so even a navigation that got past every block would load nothing.
const ELSEWHERE = "https://example.invalid/maroni-desktop-smoke";

const welcomeHeading = (page: Page) => page.getByRole("heading", { name: "Welcome to Maroni" });

// The main process logs a refused navigation or window.open with the URL's scheme only.
const navigationRefusal = (url: string) => `Blocked navigation to a ${schemeForLog(url)} URL`;
const windowOpenRefusal = (url: string) => `Blocked window.open to a ${schemeForLog(url)} URL`;

// The main process's IPC guard logs every message it refuses, with its channel. Every message in
// this run comes from the app's own page in its main frame, so the guard must refuse none: a
// rejection the page sees is then a handler refusing its arguments, not the guard its sender.
const guardRefusals = (desktop: DesktopApp) =>
  desktop
    .mainLog()
    .split("\n")
    .filter(line => line.includes("Refused an IPC message on "));
const expectNoGuardRefusal = (desktop: DesktopApp) => {
  expect(
    guardRefusals(desktop),
    "The main process's IPC guard refused a message from the app's own page, so it does not take the page's frame for the app's main frame or the frame's origin for the app's origin"
  ).toEqual([]);
};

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

// The main process writes its log into app.getPath("userData"), so where the log is shows where
// the app's data folder is.
test(`keeps its data in a temporary profile of its own${limitedBy(LIMITS.profileScope)}`, async ({
  desktop,
}) => {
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

test("writes text to the clipboard and clears it through the main process", async ({ desktop }) => {
  const { page } = desktop;
  const text = `maroni-desktop-smoke ${randomUUID()}`;
  // Read back by the page: the main process's clipboard is the system's, which the page reads.
  // readText is granted by the permission request handler, which only grants the app's origin.
  // Chromium lets only a focused document use the clipboard; Playwright turns on focus emulation
  // for the page it attaches to, so this holds whether or not the system focused the window.
  const clipboard = async () =>
    page.evaluate(async () =>
      navigator.clipboard.readText().catch((error: unknown) => `(unreadable: ${String(error)})`)
    );
  const write = async (value: unknown) =>
    page.evaluate(async argument => {
      // Declared as a method, so it takes any value, as a page that misbehaves could pass one.
      const bridge: { clipboardWriteText(text: unknown): Promise<void> } = window.electronAPI;
      return bridge.clipboardWriteText(argument).then(
        () => "written",
        (error: unknown) => `rejected: ${String(error)}`
      );
    }, value);

  expect(await write(text), "clipboardWriteText rejected the seed-phrase-like text").toBe(
    "written"
  );
  await expect
    .poll(clipboard, { message: "clipboardWriteText did not put the text on the clipboard" })
    .toBe(text);

  // The main process accepts only a string; anything else is refused before the clipboard.
  for (const value of [42, ["text"], { text }, null, undefined]) {
    expect(
      await write(value),
      `clipboardWriteText(${JSON.stringify(value)}) did not reject`
    ).toContain("Request refused");
  }
  expect(await clipboard(), "A refused write changed the clipboard").toBe(text);

  const cleared = await page.evaluate(() => {
    // Declared as a method returning unknown, to see what the bridge really returns.
    const bridge: { clipboardClear(): unknown } = window.electronAPI;
    return typeof bridge.clipboardClear();
  });
  expect(cleared, "clipboardClear returned something to the page").toBe("undefined");
  await expect.poll(clipboard, { message: "clipboardClear did not empty the clipboard" }).toBe("");
  // The rejections above came from the handler, not from the guard refusing the page.
  expectNoGuardRefusal(desktop);
});

test("lets the page itself use the clipboard of its own origin", async ({ desktop }) => {
  const { page } = desktop;
  // The permission check handler answers a permission query, with the frame's origin as a URL
  // (app://assets/); the request handler answers a read or write, with the page's URL. Both grant
  // the clipboard to the app's origin only, so both answer the same for the app's page.
  const states = await page.evaluate(async () => {
    // Declared as a method, so it takes Chromium's clipboard permission names, which the DOM
    // typings do not list.
    const permissions: { query(descriptor: { name: string }): Promise<PermissionStatus> } =
      navigator.permissions;
    const [read, write] = await Promise.all(
      ["clipboard-read", "clipboard-write"].map(async name =>
        permissions.query({ name }).then(
          status => status.state,
          (error: unknown) => `(query failed: ${String(error)})`
        )
      )
    );
    return { read, write };
  });
  expect(
    states,
    "The permission check handler does not grant the clipboard to the app's own origin"
  ).toEqual({ read: "granted", write: "granted" });

  // What the app does when the user copies an address (CopyableText) and pastes a seed phrase.
  const text = `maroni-desktop-smoke ${randomUUID()}`;
  const readBack = await page.evaluate(async value => {
    try {
      await navigator.clipboard.writeText(value);
      return await navigator.clipboard.readText();
    } catch (error) {
      return `(failed: ${String(error)})`;
    }
  }, text);
  expect(readBack, "The page could not write and read back the clipboard itself").toBe(text);
  await page.evaluate(() => {
    window.electronAPI.clipboardClear();
  });
});

test("lets the page register for update, link and lock notices", async ({ desktop }) => {
  // Registering for downloaded updates also tells the main process that the page listens. Nothing
  // is offered on a fresh run, so nothing arrives; the check is that neither side fails, that the
  // page gets nothing back, and that the main process's guard lets the message through.
  const returned = await desktop.page.evaluate(async () => {
    // Declared as methods returning unknown, to see what the bridge really returns.
    const bridge: {
      onAppUpdateDownloaded(callback: () => void): unknown;
      onAppUpdateAnnounced(callback: () => void): unknown;
      onDeeplink(callback: () => void): unknown;
      onLockRequested(callback: () => void): unknown;
      clipboardWriteText(text: string): Promise<unknown>;
    } = window.electronAPI;
    const results = [
      bridge.onAppUpdateDownloaded(() => {}),
      bridge.onAppUpdateAnnounced(() => {}),
      bridge.onDeeplink(() => {}),
      bridge.onLockRequested(() => {}),
    ];
    // The main process handles one page's messages in order, so once this answers, it has handled
    // the listener's message too. Writing an empty text leaves the clipboard empty.
    await bridge.clipboardWriteText("");
    return results.map(result => typeof result);
  });
  expect(returned, "Registering a listener returned something to the page").toEqual([
    "undefined",
    "undefined",
    "undefined",
    "undefined",
  ]);
  expectNoGuardRefusal(desktop);
  await expect(welcomeHeading(desktop.page)).toBeVisible();
});

test("refuses to install an update when none was downloaded", async ({ desktop }) => {
  // Every connection is refused, so the updater cannot have downloaded anything; should it have,
  // the test stops here rather than let the app quit to install it.
  expect(
    desktop.mainLog(),
    "The updater downloaded an update although the network is blocked"
  ).not.toContain("downloaded and ready to be installed");
  const outcome = await desktop.page.evaluate(async () =>
    window.electronAPI.installAppUpdateAndQuit().then(
      () => "resolved",
      (error: unknown) => `rejected: ${String(error)}`
    )
  );
  expect(outcome, "installAppUpdateAndQuit did not reject without a downloaded update").toContain(
    "Request refused"
  );
  // The handler refused for want of an update, not the guard for the sender.
  expectNoGuardRefusal(desktop);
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

// Where the suite cannot stand in for the system's link opener, only the link the policy drops is
// opened: handing over the https link would open the runner's real browser.
test(
  LIMITS.linkHandOffUnobserved === undefined
    ? "hands a link for a new window to the system and opens no window"
    : `drops a link for a new window that it must not hand to the system, and opens no window${limitedBy(LIMITS.linkHandOffUnobserved)}`,
  async ({ desktop }) => {
    const { page, context } = desktop;
    await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
    const before = page.url();
    // The policy hands https links to the system and drops everything else, plain http included.
    const dropped = "http://example.invalid/maroni-desktop-smoke";
    const expected = decideWindowOpen(ELSEWHERE).openExternal;
    expect(expected).not.toBeNull();
    expect(decideWindowOpen(dropped).openExternal).toBeNull();
    const handOffObserved = desktop.openedExternally() !== undefined;
    expect(
      handOffObserved,
      "The suite's stand-in for the link opener does not match the platform's stated limits"
    ).toBe(LIMITS.linkHandOffUnobserved === undefined);

    await page.evaluate(
      links => {
        for (const link of links) {
          window.open(link, "_blank");
        }
      },
      handOffObserved ? [ELSEWHERE, dropped] : [dropped]
    );
    await expect
      .poll(() => desktop.mainLog(), {
        message: `The main process did not log "${windowOpenRefusal(dropped)}"`,
      })
      .toContain(windowOpenRefusal(dropped));
    if (handOffObserved) {
      await expect
        .poll(() => desktop.openedExternally(), {
          message: "The main process did not hand the https link, and only that, to xdg-open",
        })
        .toEqual([expected]);
    }
    expect(context.pages(), "window.open opened a window in the app").toHaveLength(1);
    expect(page.url(), "The window left the app").toBe(before);
  }
);

// Last: it empties the profile the tests above share, the main process's log included. Off-boarding
// asks for this once the page has cleared its own storage, then reloads the page.
test("clears the page's storage and the main process's log when off-boarding asks", async ({
  desktop,
}) => {
  const { page } = desktop;
  await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
  const marker = `maroni-desktop-smoke-${randomUUID()}`;
  await page.evaluate(key => {
    localStorage.setItem(key, "stored before the wipe");
  }, marker);
  // The log the wipe must remove: one file, with what the tests above made the main process log.
  // Each line starts with the time it was written, so no line can come back by chance.
  expect(desktop.mainLogFiles(), "The main process has no log file to remove").toHaveLength(1);
  const loggedBefore = desktop
    .mainLog()
    .split("\n")
    .filter(line => line.trim() !== "");
  expect(loggedBefore, "The main process's log is empty before the wipe").not.toEqual([]);

  const answer = await page.evaluate(async () =>
    window.electronAPI.wipeLocalData().then(
      result => result,
      (error: unknown) => `rejected: ${String(error)}`
    )
  );
  expect(answer, "The main process did not clear everything, or refused").toEqual({
    status: "wiped",
  });
  // The file is gone, or holds only what was logged after the wipe.
  const loggedAfter = desktop.mainLog();
  expect(
    loggedBefore.filter(line => loggedAfter.includes(line)),
    "Lines of the main process's log outlived the wipe"
  ).toEqual([]);

  await page.reload();
  await expect(welcomeHeading(page)).toBeVisible({ timeout: 60_000 });
  const stored = await page.evaluate(key => localStorage.getItem(key), marker);
  expect(stored, "The page's localStorage outlived the wipe").toBeNull();
});
