import { type Page, type TestInfo } from "@playwright/test";

import { signedInLayout, unlock } from "../../src/app";
import { MAINNET_TZKT_HOST } from "../../src/mainnet";
import { expectFullyCataloged } from "../../src/maroniApi";
import {
  IPFS_GATEWAY_HOST,
  type NFTFixture,
  ipfsGateway,
  missingImage,
  pixelArtImage,
  svgImage,
  tzktFirstAccountNFTs,
} from "../../src/nfts";
import { expect, test } from "../../src/test";

// Images of every shape a gateway hands out, one of them slow and one missing.
const IMAGES = [
  svgImage("small-square", 48, 48),
  svgImage("thumbnail", 600, 600),
  svgImage("large-square", 1600, 1600),
  svgImage("wide", 1200, 300),
  svgImage("tall", 300, 1200),
  svgImage("slow", 600, 600),
  missingImage("failing"),
  pixelArtImage("pixel-art", 16),
];
const SMALL_COLLECTION: NFTFixture[] = IMAGES.map(image => ({ name: `NFT ${image.cid}`, image }));

// Tall enough for the three rows of the small collection to show in a screenshot: on a wide
// screen the main area scrolls, not the page.
const DESKTOP = { width: 1280, height: 1200 };
const PHONE = { width: 390, height: 844 };

const grid = (page: Page) => signedInLayout(page).getByTestId("nft-grid");
const tiles = (page: Page) => grid(page).getByTestId("nft-card");
const tile = (page: Page, cid: string) =>
  grid(page).getByRole("button", { name: new RegExp(`^NFT ${cid}, `) });

const openNFTs = async (page: Page, viewport: { width: number; height: number }) => {
  // The app picks its layout for the width it starts at.
  await page.setViewportSize(viewport);
  await page.goto("/");
  await unlock(page);
  await signedInLayout(page).getByRole("tab", { name: "NFTs", exact: true }).click();
  await expect(tiles(page).first()).toBeVisible();
};

/** The boxes of the tiles and their image squares, the grid's columns, and any sideways overflow. */
const measure = async (page: Page) =>
  grid(page).evaluate(element => {
    const tileElements = [...element.querySelectorAll('[data-testid="nft-card"]')];
    return {
      columns: getComputedStyle(element)
        .gridTemplateColumns.split(" ")
        .map(track => Number.parseFloat(track)),
      tiles: tileElements.map(node => {
        const { width, height } = node.getBoundingClientRect();
        const media = (
          node.querySelector('[data-testid="nft-media"]') ?? node
        ).getBoundingClientRect();
        return {
          name: node.querySelector('[data-testid="name"]')?.textContent ?? "",
          width,
          height,
          media: { width: media.width, height: media.height },
        };
      }),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      gridOverflow: element.scrollWidth - element.clientWidth,
    };
  });

type Geometry = Awaited<ReturnType<typeof measure>>;

const expectEqualTiles = ({ columns, tiles: boxes, pageOverflow, gridOverflow }: Geometry) => {
  const [first] = boxes;
  expect(first).toBeDefined();
  const column = Math.max(...columns);
  for (const box of boxes) {
    expect
      .soft(box.height, `${box.name} is as tall as every other tile`)
      .toBeCloseTo(first!.height, 0);
    expect
      .soft(box.width, `${box.name} is no wider than its column`)
      .toBeLessThanOrEqual(column + 0.5);
    expect
      .soft(box.media.height, `${box.name} has a square image area`)
      .toBeCloseTo(box.media.width, 0);
    expect
      .soft(box.media.width, `${box.name} has an image area as wide as it`)
      .toBeCloseTo(box.width, 0);
  }
  expect(pageOverflow, "the page does not scroll sideways").toBeLessThanOrEqual(0);
  expect(gridOverflow, "nothing sticks out of the grid").toBeLessThanOrEqual(0);
};

const sizes = (geometry: Geometry) =>
  geometry.tiles.map(({ name, width, height }) => ({
    name,
    width: Math.round(width),
    height: Math.round(height),
  }));

const mediaStates = async (page: Page) =>
  grid(page)
    .getByTestId("nft-media")
    .evaluateAll(nodes => nodes.map(node => node.getAttribute("data-state")));

/** Saves a screenshot with the test's results, under a name that says what it shows. */
const capture = async (page: Page, testInfo: TestInfo, name: string) => {
  const path = testInfo.outputPath(`${name}.png`);
  // The whole page: on a phone the page scrolls, and the grid runs past the screen.
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: "image/png" });
};

test("NFT tiles keep one size whatever their images, and open from the keyboard", async ({
  page,
  network,
}, testInfo) => {
  const gateway = ipfsGateway(IMAGES);
  gateway.hold(...IMAGES.map(image => image.cid));
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountNFTs(SMALL_COLLECTION));
  network.answer(IPFS_GATEWAY_HOST, gateway.responder);
  await openNFTs(page, DESKTOP);
  await expect(tiles(page)).toHaveCount(SMALL_COLLECTION.length);

  // Every image is still on its way: each tile already has its final size.
  expect(await mediaStates(page)).toEqual(SMALL_COLLECTION.map(() => "loading"));
  const loading = await measure(page);
  expectEqualTiles(loading);
  await capture(page, testInfo, "nft-grid-desktop-loading");

  // All but the slow one arrive, and the missing one fails.
  gateway.release(...IMAGES.map(image => image.cid).filter(cid => cid !== "slow"));
  await expect
    .poll(async () => mediaStates(page))
    .toEqual(
      SMALL_COLLECTION.map(({ image }) =>
        image.cid === "slow" ? "loading" : image.cid === "failing" ? "failed" : "loaded"
      )
    );
  const slowBefore = await tile(page, "slow").boundingBox();
  gateway.release("slow");
  await expect(tile(page, "slow").getByTestId("nft-media")).toHaveAttribute("data-state", "loaded");
  expect(await tile(page, "slow").boundingBox()).toEqual(slowBefore);

  const loaded = await measure(page);
  expectEqualTiles(loaded);
  expect(sizes(loaded)).toEqual(sizes(loading));
  await expect(tile(page, "failing").getByTestId("nft-fallback")).toBeVisible();
  await expect(tile(page, "pixel-art").locator("img")).toHaveAttribute("data-pixelated", "true");
  await expect(tile(page, "thumbnail").locator("img")).toHaveAttribute("data-pixelated", "false");
  await capture(page, testInfo, "nft-grid-desktop-loaded");
  await expectFullyCataloged(page, "NFTs");

  // The search button comes right before the grid; Tab moves on to the first tile.
  await signedInLayout(page)
    .getByRole("button", { name: "Search tokens and NFTs", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  const first = tile(page, "small-square");
  await expect(first).toBeFocused();
  expect(await first.evaluate(element => getComputedStyle(element).outlineStyle)).toBe("solid");
  await capture(page, testInfo, "nft-grid-desktop-focused");

  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "NFT small-square" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(first).toBeFocused();
});

test("NFT tiles keep one size at phone width", async ({ page, network }, testInfo) => {
  const gateway = ipfsGateway(IMAGES);
  gateway.hold(...IMAGES.map(image => image.cid));
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountNFTs(SMALL_COLLECTION));
  network.answer(IPFS_GATEWAY_HOST, gateway.responder);
  await openNFTs(page, PHONE);
  await expect(tiles(page)).toHaveCount(SMALL_COLLECTION.length);

  const loading = await measure(page);
  expectEqualTiles(loading);
  expect(loading.columns).toHaveLength(2);
  await capture(page, testInfo, "nft-grid-phone-loading");

  gateway.release();
  await expect
    .poll(async () => (await mediaStates(page)).filter(state => state === "loading"))
    .toEqual([]);
  const loaded = await measure(page);
  expectEqualTiles(loaded);
  expect(sizes(loaded)).toEqual(sizes(loading));
  await capture(page, testInfo, "nft-grid-phone-loaded");
});

// Above the grid's threshold of 200 tiles.
const LARGE_COLLECTION_SIZE = 600;

/** The rows the grid renders, and whether they cover the part of the grid that is on screen. */
const windowState = async (page: Page) =>
  grid(page).evaluate(element => {
    let scroller: Element | null = element.parentElement;
    while (scroller !== null && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    const view = (scroller ?? document.documentElement).getBoundingClientRect();
    const top = Math.max(view.top, element.getBoundingClientRect().top, 0);
    const bottom = Math.min(view.bottom, element.getBoundingClientRect().bottom, innerHeight);
    const items = [...element.querySelectorAll("[aria-posinset]")];
    const rects = items.map(item => item.getBoundingClientRect());
    const style = getComputedStyle(element);
    const columns = style.gridTemplateColumns.split(" ").length;
    const tileHeight = rects[0]?.height ?? 0;
    const gap = Number.parseFloat(style.rowGap);
    const rows = Math.ceil(Number(items[0]?.getAttribute("aria-setsize")) / columns);
    return {
      rendered: items.length,
      positions: items.map(item => Number(item.getAttribute("aria-posinset"))),
      columns,
      covers:
        rects.length > 0 &&
        Math.min(...rects.map(rect => rect.top)) <= top + 1 &&
        Math.max(...rects.map(rect => rect.bottom)) >= bottom - 1,
      // The grid's height against what all its rows would take: spaces and rows in step.
      heightError: Math.abs(
        element.getBoundingClientRect().height - (rows * (tileHeight + gap) - gap)
      ),
      elements: element.querySelectorAll("*").length + 1,
    };
  });

const scrollGrid = async (page: Page, fraction: number) =>
  grid(page).evaluate((element, to) => {
    let scroller: Element | null = element.parentElement;
    while (scroller !== null && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    const target = scroller ?? document.scrollingElement ?? document.documentElement;
    target.scrollTop = (target.scrollHeight - target.clientHeight) * to;
  }, fraction);

const expectWindowInStep = async (page: Page) => {
  await expect.poll(async () => (await windowState(page)).covers).toBe(true);
  const state = await windowState(page);
  expect(state.rendered).toBeLessThan(60);
  expect(state.heightError).toBeLessThan(2);
  // Whole rows, in order, without a gap.
  expect((state.positions[0]! - 1) % state.columns).toBe(0);
  expect(state.positions).toEqual(state.positions.map((_, index) => state.positions[0]! + index));
  return state;
};

test("a large NFT collection renders only the rows on screen", async ({
  page,
  network,
}, testInfo) => {
  const image = svgImage("piece", 600, 600);
  const collection = Array.from({ length: LARGE_COLLECTION_SIZE }, (_, index) => ({
    name: `Piece #${index + 1}`,
    image,
  }));
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountNFTs(collection));
  network.answer(IPFS_GATEWAY_HOST, ipfsGateway([image]).responder);
  await openNFTs(page, DESKTOP);

  const list = signedInLayout(page).getByRole("list", { name: "NFTs", exact: true });
  await expect(list.getByRole("listitem").first()).toHaveAttribute(
    "aria-setsize",
    String(LARGE_COLLECTION_SIZE)
  );
  const top = await expectWindowInStep(page);
  await testInfo.attach("window.json", {
    body: JSON.stringify({ top }, null, 2),
    contentType: "application/json",
  });
  await capture(page, testInfo, "nft-grid-large-desktop");

  await scrollGrid(page, 0.5);
  await expectWindowInStep(page);

  // A narrower window takes a column away; the spaces follow the new rows.
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect.poll(async () => (await windowState(page)).columns).toBe(2);
  await expectWindowInStep(page);

  await scrollGrid(page, 1);
  await expect(
    list.locator(`[aria-posinset="${LARGE_COLLECTION_SIZE}"]`).getByRole("button", {
      name: `Piece #${LARGE_COLLECTION_SIZE}, `,
    })
  ).toBeVisible();
  await expectWindowInStep(page);
  await capture(page, testInfo, "nft-grid-large-scrolled");
});
