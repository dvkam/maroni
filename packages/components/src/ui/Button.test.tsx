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

  it.each<AppTheme | undefined>(["web", undefined])(
    "is a solid button at the large size in the %s theme when it names neither",
    appTheme => {
      renderIn(
        appTheme,
        <>
          <Button>Continue</Button>
          <IconButton aria-label="Network actions" icon={<span>…</span>} />
        </>
      );

      for (const name of ["Continue", "Network actions"]) {
        const button = screen.getByRole("button", { name });
        expect(button).toHaveClass(classOf("buttonVariant_solid"));
        expect(button).toHaveClass(classOf("buttonSize_lg"));
      }
    }
  );

  it("is the embedded app's primary button at the medium size when it names neither", () => {
    renderIn("embed", <Button>Sign in</Button>);

    const button = screen.getByRole("button", { name: "Sign in" });
    expect(button).toHaveClass(classOf("buttonVariant_primary"));
    expect(button).toHaveClass(classOf("buttonSize_md"));
  });

  it.each<AppTheme>(["web", "embed"])("keeps the variant and the size a %s button names", theme => {
    renderIn(
      theme,
      <Button size="md" variant="ghost">
        Copy
      </Button>
    );

    const button = screen.getByRole("button", { name: "Copy" });
    expect(button).toHaveClass(classOf("buttonVariant_ghost"));
    expect(button).toHaveClass(classOf("buttonSize_md"));
    expect(button.className).not.toMatch(/buttonVariant_(solid|primary)/);
  });
});
