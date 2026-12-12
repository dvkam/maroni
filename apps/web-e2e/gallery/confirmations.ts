import { type Locator } from "@playwright/test";

import { expect } from "./test";

/**
 * Checks a confirmation that guards a destructive action: Cancel stands before the action, the
 * dialog opens with the focus on Cancel and not on the action, and Cancel closes it.
 */
export const expectCancelBeforeAction = async (dialog: Locator, action: string) => {
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  const confirm = dialog.getByRole("button", { name: action, exact: true });
  await expect(cancel, "a Cancel next to the action").toBeVisible();
  await expect(cancel).toBeFocused();
  await expect(confirm).not.toBeFocused();
  const [cancelBox, confirmBox] = await Promise.all([cancel.boundingBox(), confirm.boundingBox()]);
  expect(cancelBox?.x ?? 0, "Cancel comes before the action").toBeLessThan(confirmBox?.x ?? 0);
  expect(cancelBox?.height, "Cancel is as high as the action").toBe(confirmBox?.height);
  await cancel.click();
  await expect(dialog, "Cancel closes the dialog").toBeHidden();
};

/**
 * Where a dialog's title and the text under it sit: the title's alignment and the alignment of
 * each paragraph of the text, and the space between the title and the text.
 */
export const titleAndText = async (dialog: Locator) =>
  dialog.evaluate(root => {
    const title = root.querySelector("h1, h2, h3");
    const paragraphs = [...root.querySelectorAll("p")].filter(
      paragraph => paragraph.closest("footer") === null && paragraph.textContent.trim() !== ""
    );
    const first = paragraphs[0];
    if (title === null || first === undefined) {
      throw new Error("The dialog has a title and text");
    }
    return {
      titleAlign: getComputedStyle(title).textAlign,
      textAligns: paragraphs.map(paragraph => getComputedStyle(paragraph).textAlign),
      gap: first.getBoundingClientRect().top - title.getBoundingClientRect().bottom,
    };
  });
