import { type Shot, openState, screenshot, settle } from "../capture";
import { expect, test } from "../test";

type Box = { readonly top: number; readonly left: number; readonly width: number };

// Where the parts of a switch row of the menu sit: its icon, its label and its switch.
type RowParts = {
  readonly icon: Box & { readonly height: number };
  readonly label: Box;
  readonly control: Box;
};

for (const theme of ["light", "dark"] as const) {
  test(`the menu's Dark mode and Reduce motion rows line up, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = { entry: "settings/menu", state: "default", theme, size: gallerySize };
    await openState(page, galleryApp, shot, ["Dark mode", "Reduce motion"]);
    await settle(page);
    await screenshot(page, { ...shot, state: "switch-rows" });

    const parts = async (label: string): Promise<RowParts> =>
      page.getByRole("switch", { name: label, exact: true }).evaluate((control, name) => {
        const row = control.closest("label");
        const text = [...(row?.querySelectorAll("p") ?? [])].find(
          element => element.textContent === name
        );
        const icon = row?.querySelector("svg");
        if (row === null || text === undefined || icon === null || icon === undefined) {
          throw new Error(`The parts of the ${name} row`);
        }
        const [iconBox, labelBox, controlBox] = [icon, text, control].map(element => {
          const { top, left, width, height } = element.getBoundingClientRect();
          return { top, left, width, height };
        });
        if (iconBox === undefined || labelBox === undefined || controlBox === undefined) {
          throw new Error(`The boxes of the ${name} row`);
        }
        return { icon: iconBox, label: labelBox, control: controlBox };
      }, label);
    const dark = await parts("Dark mode");
    const motion = await parts("Reduce motion");

    for (const [name, row] of [
      ["Dark mode", dark],
      ["Reduce motion", motion],
    ] as const) {
      expect(row.icon.width, `the ${name} icon's width`).toBeCloseTo(24, 0);
      expect(row.icon.height, `the ${name} icon's height`).toBeCloseTo(24, 0);
      expect(row.icon.top, `the ${name} icon against the label's first line`).toBeCloseTo(
        row.label.top,
        0
      );
    }
    expect(motion.icon.left, "the icons' left edges").toBeCloseTo(dark.icon.left, 0);
    expect(motion.label.left, "the labels' left edges").toBeCloseTo(dark.label.left, 0);
    expect(motion.control.left, "the switches' left edges").toBeCloseTo(dark.control.left, 0);
    expect(motion.control.width, "the switches' widths").toBeCloseTo(dark.control.width, 0);
    expect(motion.control.top - motion.label.top, "the switch against the label").toBeCloseTo(
      dark.control.top - dark.label.top,
      0
    );
  });
}
