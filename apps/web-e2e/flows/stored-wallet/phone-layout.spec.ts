import { type Page } from "@playwright/test";
import { PrefixV2, b58Encode } from "@taquito/utils";

import { signedInLayout, unlock } from "../../src/app";
import { MAINNET_TZKT_HOST } from "../../src/mainnet";
import { type Responder, json } from "../../src/network";
import { IPFS_GATEWAY_HOST, ipfsGateway, nftBalanceRows, svgImage } from "../../src/nfts";
import { expect, test } from "../../src/test";
import { FIRST_ACCOUNT, RECIPIENT } from "../../src/wallet";

const PHONE = { width: 390, height: 844 };
const TZKT_LEVEL = { "Tzkt-Level": "11000000" };

// Ten tokens of contracts of their own: more than a phone's screen holds. The fields of a TzKT
// token balance that the app reads (fromRawTokenBalance in packages/core/src/TokenBalance.ts).
const TOKENS = Array.from({ length: 10 }, (_, index) => ({
  id: 500 + index,
  account: { address: FIRST_ACCOUNT },
  token: {
    id: 600 + index,
    contract: {
      address: b58Encode((index + 1).toString(16).padStart(40, "0"), PrefixV2.ContractHash),
    },
    tokenId: "0",
    standard: "fa2",
    totalSupply: "1000000000000000",
    metadata: { name: `Token ${index + 1}`, symbol: `TK${index + 1}`, decimals: "6" },
  },
  balance: String((index + 1) * 1_234_567),
  lastLevel: 10_500_000 - index,
}));

const IMAGES = Array.from({ length: 9 }, (_, index) => svgImage(`piece-${index + 1}`, 600, 600));
const NFTS = nftBalanceRows(IMAGES.map((image, index) => ({ name: `Piece ${index + 1}`, image })));

const tokenBalances: Responder = url =>
  url.pathname === "/v1/tokens/balances" && url.searchParams.get("account.in") === FIRST_ACCOUNT
    ? json("tzkt: tokens and NFTs of the first account", [...TOKENS, ...NFTS], TZKT_LEVEL)
    : undefined;

// Twelve transfers of tez to another account, the fields of TzKT's transactions that the app
// reads (TransactionOperation in packages/tzkt), and no token transfers among them.
const transactions: Responder = url => {
  if (url.pathname === "/v1/tokens/transfers" && url.searchParams.has("transactionId.in")) {
    return json("tzkt: no token transfers in the transactions", [], TZKT_LEVEL);
  }
  if (
    url.pathname !== "/v1/operations/transactions" ||
    url.searchParams.get("anyof.sender.target.initiator.in") !== FIRST_ACCOUNT
  ) {
    return undefined;
  }
  // One page: the next one, after the last id, is empty.
  const rows = url.searchParams.has("offset.cr")
    ? []
    : Array.from({ length: 12 }, (_, index) => ({
        type: "transaction",
        id: 900_000 - index,
        level: 9_000_000 - index,
        timestamp: new Date(Date.UTC(2026, 10, 30 - index, 12)).toISOString(),
        hash: "opQGJjzuy8mDnUyUr2XahQ9GAHMtbnFtFF6YXaM5c8uHjBT5MkR",
        counter: 100 + index,
        sender: { address: FIRST_ACCOUNT },
        target: { address: RECIPIENT },
        amount: (index + 1) * 1_000_000,
        status: "applied",
      }));
  return json("tzkt: transactions of the first account", rows, TZKT_LEVEL);
};

// The token lists draw each token's avatar from TzKT.
const avatars: Responder = url =>
  url.pathname.startsWith("/v1/avatars/")
    ? {
        fixture: "tzkt: token avatar",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
        contentType: "image/svg+xml",
      }
    : undefined;

const answerLists = (network: { answer: (host: string, responder: Responder) => void }) => {
  network.answer(MAINNET_TZKT_HOST, tokenBalances);
  network.answer(MAINNET_TZKT_HOST, transactions);
  network.answer("services.tzkt.io", avatars);
  network.answer(IPFS_GATEWAY_HOST, ipfsGateway(IMAGES).responder);
};

const openTab = async (page: Page, name: string) => {
  await signedInLayout(page).getByRole("tab", { name, exact: true }).click();
};

/**
 * Scrolls the page to its end, as a person does to reach the last item, and reports where the
 * last item of `selector` is then: its box, the part of it that no ancestor cuts off, the top of
 * the bottom navigation, how many of its ancestors scroll by themselves, and how far the page
 * scrolls sideways.
 */
const lastItemAtPageEnd = async (page: Page, selector: string) =>
  page.evaluate(itemSelector => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const item = [...document.querySelectorAll(itemSelector)].at(-1);
    if (item === undefined) {
      throw new Error(`No ${itemSelector} on the page`);
    }
    const box = item.getBoundingClientRect();
    let visibleTop = Math.max(box.top, 0);
    let visibleBottom = Math.min(box.bottom, window.innerHeight);
    let innerScrollers = 0;
    for (let element = item.parentElement; element !== null; element = element.parentElement) {
      if (element === document.body || element === document.documentElement) {
        break;
      }
      const { overflowY } = getComputedStyle(element);
      if (overflowY !== "visible") {
        const clip = element.getBoundingClientRect();
        visibleTop = Math.max(visibleTop, clip.top);
        visibleBottom = Math.min(visibleBottom, clip.bottom);
        if (/auto|scroll/.test(overflowY) && element.scrollHeight > element.clientHeight + 1) {
          innerScrollers += 1;
        }
      }
    }
    // The bottom navigation: the element that holds the tabs and stays on the screen.
    let navigation = document.querySelector('[data-testid="signed-in-layout"] [role="tablist"]');
    while (navigation !== null && !/sticky|fixed/.test(getComputedStyle(navigation).position)) {
      navigation = navigation.parentElement;
    }
    return {
      top: box.top,
      bottom: box.bottom,
      visibleHeight: Math.max(0, visibleBottom - visibleTop),
      navigationTop: navigation?.getBoundingClientRect().top ?? Number.NaN,
      innerScrollers,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  }, selector);

const LISTS = [
  { tab: "Tokens", item: '[data-testid="token-card"]', count: TOKENS.length },
  { tab: "NFTs", item: '[data-testid="nft-card"]', count: NFTS.length },
  { tab: "Activity", item: '[data-testid^="operation-tile"]', count: 12 },
] as const;

for (const { tab, item, count } of LISTS) {
  test(`on a phone the last item of ${tab} scrolls fully into view above the bottom navigation`, async ({
    page,
    network,
  }) => {
    answerLists(network);
    await page.setViewportSize(PHONE);
    await page.goto("/");
    await unlock(page);
    await openTab(page, tab);
    await expect(signedInLayout(page).locator(item)).toHaveCount(count);

    const last = await lastItemAtPageEnd(page, item);
    expect(last.innerScrollers, "the page scrolls as one, with no scrolling area inside").toBe(0);
    expect(last.visibleHeight, "nothing cuts the last item off").toBeCloseTo(
      last.bottom - last.top,
      0
    );
    expect(last.bottom, "the last item ends above the bottom navigation").toBeLessThanOrEqual(
      last.navigationTop
    );
    expect(last.sideways, "the page does not scroll sideways").toBeLessThanOrEqual(0);
  });
}

/** The NFT grid's columns and width. */
const gridColumns = async (page: Page) =>
  signedInLayout(page)
    .getByTestId("nft-grid")
    .evaluate(element => ({
      columns: getComputedStyle(element).gridTemplateColumns.split(" ").length,
      width: Math.round(element.getBoundingClientRect().width),
    }));

const DESKTOP = { width: 1280, height: 800 };
const TABLET = { width: 768, height: 1024 };

test("resizing the window across breakpoints gives the NFT grid the columns of each width", async ({
  page,
  network,
}) => {
  answerLists(network);
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await unlock(page);
  await openTab(page, "NFTs");
  const tiles = signedInLayout(page).getByTestId("nft-card");
  await expect(tiles).toHaveCount(NFTS.length);

  // What each width gives when the page is loaded at it.
  const loadedAt = new Map<number, Awaited<ReturnType<typeof gridColumns>>>();
  for (const viewport of [PHONE, TABLET, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.reload();
    await expect(tiles).toHaveCount(NFTS.length);
    loadedAt.set(viewport.width, await gridColumns(page));
  }
  expect(loadedAt.get(PHONE.width)?.columns).toBe(2);

  // The same, without a reload, from wide to narrow and back.
  for (const viewport of [PHONE, DESKTOP, TABLET, PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await expect
      .poll(async () => gridColumns(page), { message: `the grid at ${viewport.width}px` })
      .toEqual(loadedAt.get(viewport.width));
  }
});

// The window width from which the sidebar sits beside the main area (the md breakpoint).
const SIDEBAR_FROM = 768;

test("the NFT grid never loses a column as the window gets wider", async ({ page, network }) => {
  answerLists(network);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");
  await unlock(page);
  await openTab(page, "NFTs");
  await expect(signedInLayout(page).getByTestId("nft-card")).toHaveCount(NFTS.length);

  const sweep: { width: number; columns: number }[] = [];
  for (let width = 320; width <= 1400; width += 10) {
    await page.setViewportSize({ width, height: 900 });
    // Two frames: one for the resize, one for a re-render at a new breakpoint.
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
    sweep.push({ width, columns: (await gridColumns(page)).columns });
  }

  expect(Math.min(...sweep.map(({ columns }) => columns)), "at least two columns").toBe(2);
  // At the md breakpoint the sidebar takes 340px of the width beside the grid, so the count
  // starts again there; within each layout it only grows.
  for (const layout of [
    sweep.filter(({ width }) => width < SIDEBAR_FROM),
    sweep.filter(({ width }) => width >= SIDEBAR_FROM),
  ]) {
    const counts = layout.map(({ columns }) => columns);
    expect(counts, `columns from ${layout[0]?.width}px to ${layout.at(-1)?.width}px`).toEqual(
      counts.toSorted((a, b) => a - b)
    );
  }
});
