import Module from "node:module";
import { type ReactNode, createElement } from "react";

import * as reactNativeMock from "./test/reactNativeMock";
import { View } from "./test/reactNativeMock";

const nodeModule = Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};
const originalLoad = nodeModule._load;
nodeModule._load = (request: string, parent: unknown, isMain: boolean): unknown => {
  if (request === "react-native") {
    return reactNativeMock;
  }
  if (request.startsWith("react-native/Libraries/Utilities/codegenNativeComponent")) {
    return { default: () => View };
  }
  return originalLoad.call(Module, request, parent, isMain);
};

vi.mock("react-native", async () => import("./test/reactNativeMock"));

vi.mock("react-native-svg", () => {
  const Svg = ({ children, testID }: { children?: ReactNode; testID?: string }) =>
    createElement(View, { testID }, children);
  const Primitive = () => null;
  return {
    default: Svg,
    Svg,
    Circle: Primitive,
    Line: Primitive,
    Path: Primitive,
    Polyline: Primitive,
    Rect: Primitive,
  };
});

vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: { children?: ReactNode }) => createElement(View, null, children),
  SafeAreaView: ({ children }: { children?: ReactNode }) => createElement(View, null, children),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("expo-router", () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  })),
}));

vi.mock("expo-linking", () => ({
  addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  createURL: vi.fn((path: string) => `maroni://${path}`),
  openURL: vi.fn().mockResolvedValue(true),
}));

vi.mock("expo-web-browser", () => ({
  openBrowserAsync: vi.fn().mockResolvedValue({ type: "opened" }),
}));

vi.mock("expo-clipboard", () => ({
  getStringAsync: vi.fn().mockResolvedValue(""),
  setStringAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn().mockResolvedValue(undefined),
  },
}));
