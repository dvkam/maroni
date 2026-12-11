import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type Browser, type Page, type TestInfo } from "@playwright/test";

import {
  type GalleryApp,
  type GallerySize,
  type GalleryTheme,
  SCREENS_DIR,
  galleryOrigin,
} from "./apps";
import { contextOptions, expect, guardContext } from "./test";
import { expectFullyCataloged } from "../src/maroniApi";
import { type NetworkGuard } from "../src/network";

/** The time every gallery page reads, so dates and countdowns are the same in every run. */
export const GALLERY_TIME = Date.parse("2026-12-11T10:00:00Z");

/** What a capture shows: a state of an entry, in a theme, at a size. */
export type Shot = {
  readonly entry: string;
  readonly state: string;
  readonly theme: GalleryTheme;
  readonly size: GallerySize;
  /** Maroni's own "Reduce motion" setting switched on. */
  readonly reduceMotion?: boolean;
};

/** `<feature>/<screen>--<state>--<theme>--<size>`, the path of a capture without extension. */
export const captureName = ({ entry, state, theme, size, reduceMotion }: Shot) =>
  `${entry}--${state}${reduceMotion === true ? "-reduced-motion" : ""}--${theme}--${size.name}`;

export type GalleryStateInfo = { readonly name: string; readonly texts: readonly string[] };

declare global {
  interface Window {
    /** What a gallery page says about itself (apps/web/gallery/main.tsx, apps/desktop/gallery/main.tsx). */
    readonly maroniGallery?: {
      readonly entries: readonly string[];
      readonly states?: readonly GalleryStateInfo[];
      readonly cataloged?: boolean;
    };
  }
}

const galleryUrl = (app: GalleryApp, query: Record<string, string>) =>
  `${galleryOrigin(app)}/gallery/index.html?${new URLSearchParams(query).toString()}`;

/** The states an entry declares, and whether its controls are checked against the catalog. */
export const entryStates = async (page: Page, app: GalleryApp, entry: string) => {
  await page.goto(galleryUrl(app, { entry }));
  await page.waitForFunction(() => window.maroniGallery !== undefined);
  const { states, cataloged } = (await page.evaluate(() => window.maroniGallery)) ?? {};
  if (states === undefined || states.length === 0) {
    throw new Error(`The gallery has no states for ${entry}`);
  }
  return { states, cataloged: cataloged === true };
};

/**
 * Opens a state of an entry and waits for the texts that define it. The page's clock is fixed
 * before it loads; its timers keep running, so the app's own delays and intervals still fire.
 */
export const openState = async (
  page: Page,
  app: GalleryApp,
  shot: Omit<Shot, "size">,
  texts: readonly string[] = []
) => {
  await page.clock.setFixedTime(GALLERY_TIME);
  await page.goto(
    galleryUrl(app, {
      entry: shot.entry,
      state: shot.state,
      ...(shot.theme === "desktop" ? {} : { theme: shot.theme }),
      ...(shot.reduceMotion === true ? { motion: "reduce" } : {}),
    })
  );
  // A text on the screen, or the name of a control that shows only an icon.
  for (const text of texts) {
    await expect(
      page
        .getByText(text)
        .or(page.getByLabel(text, { exact: true }))
        .first(),
      `"${text}" on ${shot.entry} ${shot.state}`
    ).toBeVisible();
  }
};

/**
 * Waits until the screen stands still: fonts loaded and every finite animation and transition
 * over. Endless ones, such as a spinner, are left running.
 */
export const settle = async (page: Page) => {
  await page.evaluate(async () => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        animation =>
          animation.playState !== "running" ||
          animation.effect?.getComputedTiming().iterations === Infinity
      )
  );
  // A frame more, for what the end of a transition changed.
  await page.evaluate(
    async () =>
      new Promise<void>(resolve => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      })
  );
};

// The tallest a screenshot of the whole screen gets: a windowed list of thousands of rows would
// otherwise make one of hundreds of thousands of pixels.
const MAX_FULL_HEIGHT = 4000;

// How tall the window has to be to show everything without scrolling: the page itself, and
// every element that scrolls, such as a modal taller than the window.
const fullHeight = async (page: Page) =>
  page.evaluate(() => {
    let height = document.documentElement.scrollHeight;
    for (const element of document.querySelectorAll("*")) {
      const { overflowY } = getComputedStyle(element);
      const hidden = element.scrollHeight - element.clientHeight;
      if ((overflowY === "auto" || overflowY === "scroll") && hidden > 1) {
        height = Math.max(height, window.innerHeight + hidden);
      }
    }
    return height;
  });

const shoot = async (page: Page, name: string) => {
  const path = join(SCREENS_DIR, `${name}.png`);
  await mkdir(dirname(path), { recursive: true });
  await page.screenshot({ path, caret: "hide" });
};

/**
 * Saves what the window shows once the screen stands still, with the text caret hidden. When
 * the screen does not fit the window, it saves a second one, `<size>-full`, with the window
 * made tall enough to show all of it (up to 4,000 pixels).
 */
export const screenshot = async (page: Page, shot: Shot) => {
  await settle(page);
  const name = captureName(shot);
  await shoot(page, name);
  const viewport = page.viewportSize();
  const height = Math.min(await fullHeight(page), MAX_FULL_HEIGHT);
  if (viewport === null || height <= viewport.height + 1) {
    return;
  }
  await page.setViewportSize({ width: viewport.width, height });
  try {
    await settle(page);
    await shoot(
      page,
      captureName({ ...shot, size: { ...shot.size, name: `${shot.size.name}-full` } })
    );
  } finally {
    await page.setViewportSize(viewport);
  }
};

/** Opens a state, checks its texts and the catalog of its controls, and screenshots it. */
export const captureState = async (
  page: Page,
  app: GalleryApp,
  shot: Shot,
  { texts, cataloged }: { texts: readonly string[]; cataloged: boolean }
) => {
  await openState(page, app, shot, texts);
  if (cataloged) {
    await expectFullyCataloged(page, `${shot.entry} ${shot.state}`);
  }
  await screenshot(page, shot);
};

/**
 * Records a short video of an interaction in a browser context of its own, with a network guard
 * of its own that `interact` can add answers to, and saves it next to the screenshots as
 * `<capture name>.webm`.
 */
export const record = async (
  browser: Browser,
  testInfo: TestInfo,
  app: GalleryApp,
  shot: Shot,
  interact: (page: Page, network: NetworkGuard) => Promise<void>
) => {
  const { size } = shot;
  const context = await browser.newContext({
    ...contextOptions(size),
    recordVideo: {
      dir: testInfo.outputPath("videos"),
      size: { width: size.width, height: size.height },
    },
  });
  const guard = await guardContext(context, app);
  const page = await context.newPage();
  try {
    await interact(page, guard);
  } finally {
    await context.close();
  }
  const video = page.video();
  if (video === null) {
    throw new Error("The context recorded no video");
  }
  const path = join(SCREENS_DIR, `${captureName(shot)}.webm`);
  await mkdir(dirname(path), { recursive: true });
  await video.saveAs(path);
  await video.delete();
  guard.verify();
};
