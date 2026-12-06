import { useColorMode } from "@maroni/components/ui";

import colors from "./colors";
import theme from "./theme";
import { render, screen, userEvent, waitFor } from "../mocks/testUtils";

const DesktopThemeProbe = () => {
  const { colorMode, toggleColorMode } = useColorMode();

  return (
    <div>
      <span data-testid="desktop-color-mode">{colorMode}</span>
      <span data-testid="desktop-bg-token">{colors.gray[900]}</span>
      <span data-testid="desktop-accent-token">{colors.orange}</span>
      <button onClick={toggleColorMode} type="button">
        Toggle desktop theme
      </button>
    </div>
  );
};

describe("Desktop dark/light theme regression baseline", () => {
  it("defaults to dark mode and toggles cleanly between dark and light modes", async () => {
    const user = userEvent.setup();
    render(<DesktopThemeProbe />);

    expect(theme["config"].initialColorMode).toBe("dark");
    expect(screen.getByTestId("desktop-color-mode")).toHaveTextContent("dark");
    expect(screen.getByTestId("desktop-bg-token")).toHaveTextContent(colors.gray[900]);
    expect(screen.getByTestId("desktop-accent-token")).toHaveTextContent(colors.orange);

    await user.click(screen.getByRole("button", { name: "Toggle desktop theme" }));

    await waitFor(() => {
      expect(screen.getByTestId("desktop-color-mode")).toHaveTextContent("light");
    });

    await user.click(screen.getByRole("button", { name: "Toggle desktop theme" }));

    await waitFor(() => {
      expect(screen.getByTestId("desktop-color-mode")).toHaveTextContent("dark");
    });
  });
});
