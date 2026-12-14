import { signPage, signedInLayout, unlock } from "../../src/app";
import { MAINNET_RPC_HOST, MAINNET_TZKT_HOST } from "../../src/mainnet";
import { NODE_ANSWERS, nodePreparingTransfers } from "../../src/mainnetNode";
import { type Responder, json } from "../../src/network";
import { expect, test } from "../../src/test";
import { FIRST_ACCOUNT, RECIPIENT } from "../../src/wallet";

const contract = "KT1XRPEPXbZK25r3Htzp2o1x7xdMMmfocKNW";

for (const decimals of [undefined, "0", "12"]) {
  test(`CSV token precision ${decimals ?? "missing"}`, async ({ page, network }) => {
    const balances: Responder = url =>
      url.pathname === "/v1/tokens/balances" && url.searchParams.get("account.in") === FIRST_ACCOUNT
        ? json(
            "tzkt: synthetic token balance",
            [
              {
                id: 1,
                account: { address: FIRST_ACCOUNT },
                token: {
                  id: 2,
                  contract: { address: contract },
                  tokenId: "0",
                  standard: "fa2",
                  totalSupply: "1000000000000000",
                  metadata: {
                    name: "Precision token",
                    symbol: "TEST",
                    ...(decimals === undefined ? {} : { decimals }),
                  },
                },
                balance: "25000000000000",
                lastLevel: 10_000_000,
              },
            ],
            { "Tzkt-Level": "11000000" }
          )
        : undefined;
    network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
    network.answer(MAINNET_TZKT_HOST, balances);
    network.answer("services.tzkt.io", url =>
      url.pathname === `/v1/avatars/${contract}`
        ? {
            fixture: "tzkt: synthetic token avatar",
            body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
            contentType: "image/svg+xml",
          }
        : undefined
    );
    await page.goto("/");
    await unlock(page);
    await expect(signedInLayout(page).getByTestId("token-card")).toHaveCount(1);
    await page.getByRole("button", { name: "Batch, empty", exact: true }).click();
    const cart = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("heading", { name: "Batch", exact: true }) });
    await cart.getByLabel("Import CSV file", { exact: true }).setInputFiles({
      name: "precision.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`${RECIPIENT},1\n${RECIPIENT},12,${contract},0`),
    });
    const rows = cart.getByTestId("batch-row-description");
    if (decimals === undefined) {
      await expect(
        cart.getByText(
          `Token ${contract} 0 does not declare a usable number of decimals, so its amount cannot be converted and this row has to be removed`,
          { exact: false }
        )
      ).toBeVisible();
      await expect(rows).toHaveCount(0);
      await expect(cart.getByText("Your batch is empty", { exact: true })).toBeVisible();
      expect(
        network.answered().filter(answer => answer.fixture === NODE_ANSWERS.simulation)
      ).toHaveLength(0);
      return;
    }
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText("12");
    await cart.getByRole("button", { name: "Save as template", exact: true }).click();
    const save = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("heading", { name: "Save as template", exact: true }) });
    await save.getByLabel("Name").fill("Precision");
    await save.getByLabel("Name").press("Enter");
    await expect(save).toBeHidden();
    await cart.getByRole("button", { name: "Clear all", exact: true }).click();
    const clear = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("heading", { name: "Clear batch", exact: true }) });
    await clear.getByRole("button", { name: "Clear batch", exact: true }).click();
    await expect(rows).toHaveCount(0);
    await cart.getByRole("button", { name: "Load template Precision", exact: true }).click();
    await expect(rows).toHaveCount(2);
    await cart.getByRole("button", { name: "Sign", exact: true }).click();
    await expect(signPage(page)).toBeVisible();
    const baseAmount = decimals === "0" ? "12" : "12000000000000";
    await expect
      .poll(() =>
        network
          .answered()
          .filter(answer => answer.fixture === NODE_ANSWERS.simulation)
          .map(answer => answer.body)
          .join(" ")
      )
      .toContain(`"int":"${baseAmount}"`);
  });
}
