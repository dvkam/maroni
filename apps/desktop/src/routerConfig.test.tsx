import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { MaroniStoreProvider, makeQueryClient, makeStore } from "@maroni/state";
import { render, screen } from "@testing-library/react";

import { MaroniTheme } from "./providers/MaroniTheme";
import { createDesktopRouter } from "./routerConfig";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the welcome route", () => {
  it("shows the welcome screen and neither asks the main process for anything nor writes storage", async () => {
    // Every function of the bridge, so that any call shows.
    const bridge = new Proxy({} as Record<string, ReturnType<typeof vi.fn>>, {
      get: (functions, name: string) => (functions[name] ??= vi.fn()),
    });
    vi.stubGlobal("electronAPI", bridge);
    const router = createDesktopRouter(createMemoryHistory({ initialEntries: ["/welcome"] }));

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <MaroniTheme>
          <MaroniStoreProvider store={makeStore()}>
            <RouterProvider router={router} />
          </MaroniStoreProvider>
        </MaroniTheme>
      </QueryClientProvider>
    );

    expect(await screen.findByRole("button", { name: "Get started" })).toBeVisible();
    expect(Object.keys(bridge)).toEqual([]);
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
