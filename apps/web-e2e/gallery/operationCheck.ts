import { type Page } from "@playwright/test";

import { type GalleryApp, type GallerySize, type GalleryTheme } from "./apps";
import { openState, screenshot } from "./capture";
import { expect } from "./test";

const SIMULATION = "**/chains/main/blocks/head/helpers/scripts/simulate_operation";

/**
 * Captures the states of a dApp operation sign page's check that depend on the outside world:
 * while the node's simulation runs (held, then let through to the suite's answer), when the node
 * cannot answer it (an error), and when the check cannot run at all (its code does not load).
 */
export const captureSimulationStates = async (
  page: Page,
  app: GalleryApp,
  shot: { entry: string; theme: GalleryTheme; size: GallerySize }
) => {
  // Routes of the page come before the network guard's, which answers what they pass on.
  const gate: { release?: () => void } = {};
  const held = new Promise<void>(resolve => {
    gate.release = resolve;
  });
  await page.route(SIMULATION, async route => {
    await held;
    await route.fallback();
  });
  await openState(page, app, { ...shot, state: "clear" }, ["Checking what this operation does"]);
  await screenshot(page, { ...shot, state: "pending" });
  gate.release?.();
  await expect(page.getByText("No problems found").first()).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });

  await page.route(SIMULATION, async route =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify([
        { kind: "temporary", id: "failure", msg: "gallery: node unavailable" },
      ]),
    })
  );
  await openState(page, app, { ...shot, state: "clear" }, [
    "The effect of this operation could not be previewed",
  ]);
  await screenshot(page, { ...shot, state: "simulation-unavailable" });
  await page.unrouteAll({ behavior: "wait" });

  // The check's code, which the page downloads when it opens, does not arrive: the check cannot
  // run at all.
  await page.route(/\/assets\/checkOperationToSign-[^/]*\.js$/, async route => route.abort());
  await openState(page, app, { ...shot, state: "clear" }, ["This request could not be checked"]);
  await screenshot(page, { ...shot, state: "check-failed" });
  await page.unrouteAll({ behavior: "wait" });
};
