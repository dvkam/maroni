import { useColorMode } from "@chakra-ui/react";
import { renderHook } from "@testing-library/react";
import { type Mock } from "vitest";

import { dark, light } from "./colors";
import { useColor } from "./useColor";

vi.mock("@chakra-ui/react", async () => ({
  ...await vi.importActual<typeof import("@chakra-ui/react")>("@chakra-ui/react"),
  useColorMode: vi.fn(),
}));

describe("useColor", () => {
  const mockUseColorMode = useColorMode as Mock;

  it("returns correct grey color based on color mode", () => {
    mockUseColorMode.mockReturnValue({ colorMode: "light" });
    const { result } = renderHook(() => useColor());
    expect(result.current("500")).toBe(light.grey[500]);

    mockUseColorMode.mockReturnValue({ colorMode: "dark" });
    const { result: resultDark } = renderHook(() => useColor());
    expect(resultDark.current("500")).toBe(dark.grey[500]);
  });

  it("returns correct color based on color mode", () => {
    mockUseColorMode.mockReturnValue({ colorMode: "light" });
    const { result } = renderHook(() => useColor());
    expect(result.current("red")).toBe(light.red);

    mockUseColorMode.mockReturnValue({ colorMode: "dark" });
    const { result: resultDark } = renderHook(() => useColor());
    expect(resultDark.current("red")).toBe(dark.red);
  });

  it("returns correct custom color based on color mode", () => {
    mockUseColorMode.mockReturnValue({ colorMode: "light" });
    const { result } = renderHook(() => useColor());
    expect(result.current("red", "100")).toBe(light.red);

    mockUseColorMode.mockReturnValue({ colorMode: "dark" });
    const { result: resultDark } = renderHook(() => useColor());
    expect(resultDark.current("100", "lightgreen")).toBe("lightgreen");
  });
});
