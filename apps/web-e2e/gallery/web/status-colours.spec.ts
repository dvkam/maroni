import { openState, settle } from "../capture";
import { checkAlert, colorsOf, contrast, findingIcon, hueApart } from "../layout";
import { expect, test } from "../test";

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;
const HUE_APART = 30;

for (const theme of ["light", "dark"] as const) {
  test(`a caution reads as a warning, apart from a high risk, ${theme}`, async ({
    page,
    galleryApp,
  }) => {
    const sign = { entry: "signing-checks/sign-payload", theme } as const;
    await openState(page, galleryApp, { ...sign, state: "warned" }, ["Check this before you sign"]);
    await settle(page);
    const caution = await colorsOf(findingIcon(page, /^Caution:/));
    const warningBorder = await colorsOf(checkAlert(page), "border-left-color");
    expect(contrast(caution.color, caution.background), "the caution icon").toBeGreaterThanOrEqual(
      AA_NON_TEXT
    );

    await openState(page, galleryApp, { ...sign, state: "gated" }, [
      "Signing this is not recommended",
    ]);
    await settle(page);
    const risk = await colorsOf(findingIcon(page, /^High risk:/));
    const errorBorder = await colorsOf(checkAlert(page), "border-left-color");
    expect(contrast(risk.color, risk.background), "the high-risk icon").toBeGreaterThanOrEqual(
      AA_NON_TEXT
    );

    expect(
      hueApart(caution.color, risk.color),
      "caution and high-risk icons"
    ).toBeGreaterThanOrEqual(HUE_APART);
    expect(
      hueApart(warningBorder.color, errorBorder.color),
      "the borders of a warning and an error"
    ).toBeGreaterThanOrEqual(HUE_APART);
  });

  test(`an amount received and a count of wrong passwords are readable, ${theme}`, async ({
    page,
    galleryApp,
  }) => {
    await openState(
      page,
      galleryApp,
      { entry: "signing-checks/operation", state: "receive-tokens", theme },
      ["You receive"]
    );
    await settle(page);
    const received = page
      .getByText("You receive", { exact: true })
      .locator("xpath=following-sibling::*[1]");
    const amount = await colorsOf(received);
    expect(contrast(amount.color, amount.background), "the amount received").toBeGreaterThanOrEqual(
      AA_TEXT
    );

    await openState(
      page,
      galleryApp,
      { entry: "security/panel", state: "two-wrong-passwords", theme },
      ["2 failed attempts in a row"]
    );
    await settle(page);
    const count = await colorsOf(page.getByText("2 failed attempts in a row", { exact: true }));
    expect(contrast(count.color, count.background), "the count").toBeGreaterThanOrEqual(AA_TEXT);
  });

  test(`an outlined button keeps its text readable under the pointer, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    test.skip(gallerySize.isPhone, "A phone has no pointer to hover with.");
    await openState(
      page,
      galleryApp,
      { entry: "security/panel", state: "no-wrong-passwords", theme },
      ["No failed attempts"]
    );
    const button = page.getByRole("button", { name: "Change password", exact: true });
    await button.scrollIntoViewIfNeeded();
    await settle(page);
    const resting = await colorsOf(button);
    await button.hover();
    // The colour changes with a short transition.
    await expect
      .poll(async () => (await colorsOf(button)).color, { message: "the hover colour" })
      .not.toEqual(resting.color);
    await settle(page);
    const hovered = await colorsOf(button);
    expect(contrast(hovered.color, hovered.background), "hovered text").toBeGreaterThanOrEqual(
      AA_TEXT
    );
  });
}
