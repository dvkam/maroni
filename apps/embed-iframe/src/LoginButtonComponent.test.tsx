import { MaroniUiProvider } from "@maroni/components/ui";
import { render, screen } from "@testing-library/react";

import { LoginButtonComponent } from "./LoginButtonComponent";

// The embedded app has no screen gallery; its sign-in button is checked here for the look the
// embedded app's theme gives a button that names no variant.
describe("<LoginButtonComponent />", () => {
  it("is the embedded app's primary button, at the large size it names", () => {
    render(
      <MaroniUiProvider appTheme="embed" initialColorMode="light">
        <LoginButtonComponent loginType="google" onClick={() => {}} prefix="Continue with" />
      </MaroniUiProvider>
    );

    const button = screen.getByRole("button", { name: "Continue with Google" });
    expect(button.className).toMatch(/buttonVariant_primary/);
    expect(button.className).toMatch(/buttonSize_lg/);
    expect(document.documentElement.dataset["appTheme"]).toBe("embed");
  });
});
