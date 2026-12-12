import { type ReactNode } from "react";

import { type AppTheme } from "./appTheme";
import { MaroniUiProvider } from "./MaroniUiProvider";
import { Button, IconButton } from "./Primitives";
import styles from "./styles/ui.module.css";
import { render, screen } from "../testUtils";

const classOf = (name: string) => {
  const className = styles[name];
  if (className === undefined) {
    throw new Error(`No class ${name} in ui.module.css`);
  }
  return className;
};

const renderIn = (appTheme: AppTheme | undefined, children: ReactNode) =>
  render(<MaroniUiProvider appTheme={appTheme}>{children}</MaroniUiProvider>);

describe("Button defaults", () => {
  it("is a primary button at the medium size on the desktop when it names neither", () => {
    renderIn(
      "desktop",
      <>
        <Button>Send</Button>
        <IconButton aria-label="Refresh" icon={<span>R</span>} />
      </>
    );

    for (const name of ["Send", "Refresh"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveClass(classOf("buttonVariant_primary"));
      expect(button).toHaveClass(classOf("buttonSize_md"));
    }
  });

  it("keeps the variant and the size a desktop button names", () => {
    renderIn(
      "desktop",
      <Button size="lg" variant="tertiary">
        Buy Tez
      </Button>
    );

    const button = screen.getByRole("button", { name: "Buy Tez" });
    expect(button).toHaveClass(classOf("buttonVariant_tertiary"));
    expect(button).toHaveClass(classOf("buttonSize_lg"));
    expect(button).not.toHaveClass(classOf("buttonVariant_primary"));
  });

  it.each<AppTheme | undefined>(["web", "embed", undefined])(
    "is a plain button at the large size in the %s theme",
    appTheme => {
      renderIn(appTheme, <Button>Continue</Button>);

      const button = screen.getByRole("button", { name: "Continue" });
      expect(button).toHaveClass(classOf("buttonSize_lg"));
      expect(button.className).not.toMatch(/buttonVariant_/);
    }
  );
});
