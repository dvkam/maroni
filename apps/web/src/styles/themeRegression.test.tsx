import { useColorMode } from "@chakra-ui/react";
import { render as rawRender } from "@testing-library/react";
import {
  DynamicDrawerContext,
  DynamicModalContext,
  useDynamicDrawer,
  useDynamicModal,
} from "@umami/components";
import { mockImplicitAccount } from "@umami/core";
import { accountsActions, addTestAccount, makeStore } from "@umami/state";
import { useEffect, useRef } from "react";
import { Provider } from "react-redux";

import { dark, light } from "./colors";
import { useColor } from "./useColor";
import { Menu } from "../components/Menu/Menu";
import { UmamiTheme } from "../providers/UmamiTheme";
import { render, screen, userEvent, waitFor } from "../testUtils";

vi.mock("@chakra-ui/react", async () => vi.importActual("@chakra-ui/react"));
vi.mock("@chakra-ui/system", async () => vi.importActual("@chakra-ui/system"));

const ThemeProbe = () => {
  const { colorMode, toggleColorMode } = useColorMode();
  const color = useColor();

  return (
    <div>
      <span data-testid="color-mode">{colorMode}</span>
      <span data-testid="grey-500">{color("500")}</span>
      <span data-testid="accent-red">{color("red")}</span>
      <span data-testid="custom-pair">{color("white", "black")}</span>
      <button onClick={toggleColorMode} type="button">
        Toggle theme
      </button>
    </div>
  );
};

const ThemedMenuDrawerHarness = () => {
  const dynamicModal = useDynamicModal();
  const dynamicDrawer = useDynamicDrawer();
  const openedRef = useRef(false);

  useEffect(() => {
    if (!openedRef.current) {
      openedRef.current = true;
      void dynamicDrawer.openWith(<Menu onWalletConnect={vi.fn().mockResolvedValue(undefined)} />);
    }
  }, [dynamicDrawer]);

  return (
    <DynamicModalContext value={dynamicModal}>
      <DynamicDrawerContext value={dynamicDrawer}>
        <ThemeProbe />
        {dynamicModal.content}
        {dynamicDrawer.content}
      </DynamicDrawerContext>
    </DynamicModalContext>
  );
};

describe("Web dark/light theme regression baseline", () => {
  it("toggles between dark and light color modes inside UmamiTheme and resolves theme tokens", async () => {
    const user = userEvent.setup();
    render(
      <UmamiTheme>
        <ThemeProbe />
      </UmamiTheme>
    );

    // Default theme config starts in dark mode
    expect(screen.getByTestId("color-mode")).toHaveTextContent("dark");
    expect(screen.getByTestId("grey-500")).toHaveTextContent(dark.grey[500]);
    expect(screen.getByTestId("accent-red")).toHaveTextContent(dark.red);
    expect(screen.getByTestId("custom-pair")).toHaveTextContent(dark.grey.black);

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));

    await waitFor(() => {
      expect(screen.getByTestId("color-mode")).toHaveTextContent("light");
    });
    expect(screen.getByTestId("grey-500")).toHaveTextContent(light.grey[500]);
    expect(screen.getByTestId("accent-red")).toHaveTextContent(light.red);
    expect(screen.getByTestId("custom-pair")).toHaveTextContent(light.grey.white);

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));

    await waitFor(() => {
      expect(screen.getByTestId("color-mode")).toHaveTextContent("dark");
    });
  });

  it("switches Menu drawer label and color mode between Dark mode and Light mode", async () => {
    const user = userEvent.setup();
    const store = makeStore();
    const account = mockImplicitAccount(0);
    addTestAccount(store, account);
    store.dispatch(accountsActions.setCurrent(account.address.pkh));

    rawRender(
      <UmamiTheme>
        <Provider store={store}>
          <ThemedMenuDrawerHarness />
        </Provider>
      </UmamiTheme>
    );

    const darkButton = await screen.findByRole("button", { name: "Dark mode" });
    expect(darkButton).toBeVisible();
    await user.click(darkButton);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Light mode" })).toBeVisible();
      expect(screen.getByTestId("color-mode")).toHaveTextContent("light");
    });

    await user.click(screen.getByRole("button", { name: "Light mode" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Dark mode" })).toBeVisible();
      expect(screen.getByTestId("color-mode")).toHaveTextContent("dark");
    });
  });
});
