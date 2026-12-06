import Module from "node:module";
import { type ComponentType, type ReactNode, createElement } from "react";

import * as reactNativeMock from "./test/reactNativeMock";
import { Text, TextInput, TouchableOpacity, View } from "./test/reactNativeMock";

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

type GenericProps = Record<string, unknown> & {
  children?: ReactNode;
  testID?: string;
  "data-testid"?: string;
};

const withTestId = (props: GenericProps): Record<string, unknown> => {
  const { "data-testid": dataTestId, testID, ...rest } = props;
  if (testID !== undefined || dataTestId !== undefined) {
    return { ...rest, testID: testID ?? dataTestId };
  }
  return rest;
};

vi.mock("tamagui", () => {
  const YStack = ({ children, ...props }: GenericProps) =>
    createElement(View, withTestId(props), children);
  const XStack = ({ children, ...props }: GenericProps) =>
    createElement(View, withTestId(props), children);
  const Stack = ({ children, ...props }: GenericProps) =>
    createElement(View, withTestId(props), children);
  const Form = ({ children, ...props }: GenericProps) =>
    createElement(View, withTestId(props), children);
  const Label = ({ children, ...props }: GenericProps) =>
    createElement(Text, withTestId(props), children);
  const TamaguiText = ({ children, ...props }: GenericProps) =>
    createElement(Text, withTestId(props), children);
  const Image = ({ children, ...props }: GenericProps) =>
    createElement("Image", withTestId(props), children);
  const Input = ({
    value,
    onChangeText,
    placeholder,
    disabled,
    ref: _ignoredRef,
    ...props
  }: GenericProps & {
    value?: string;
    onChangeText?: (text: string) => void;
    placeholder?: string;
    disabled?: boolean;
    ref?: unknown;
  }) =>
    createElement(TextInput, {
      ...withTestId(props),
      value,
      onChangeText,
      placeholder,
      editable: !disabled,
    });

  const Button = ({
    children,
    onPress,
    disabled,
    ...props
  }: GenericProps & { onPress?: () => void; disabled?: boolean }) =>
    createElement(
      TouchableOpacity,
      {
        ...withTestId(props),
        accessibilityRole: "button",
        accessibilityState: { disabled: Boolean(disabled) },
        disabled: Boolean(disabled),
        onPress: disabled ? undefined : onPress,
      },
      typeof children === "string" ? createElement(Text, null, children) : children
    );

  const SwitchThumb = ({ children, ...props }: GenericProps) =>
    createElement(View, withTestId(props), children);
  const Switch = Object.assign(
    ({
      checked,
      onCheckedChange,
      children,
      id,
      ...props
    }: GenericProps & {
      checked?: boolean;
      onCheckedChange?: (next: boolean) => void;
      id?: string;
    }) =>
      createElement(
        TouchableOpacity,
        {
          ...withTestId(props),
          testID: (props.testID ?? props["data-testid"] ?? id) as string | undefined,
          accessibilityRole: "switch",
          accessibilityState: { checked: Boolean(checked) },
          onPress: () => onCheckedChange?.(!checked),
        },
        children
      ),
    { Thumb: SwitchThumb }
  );

  const DialogOverlay = ({ children, ...props }: GenericProps) =>
    createElement(View, { ...withTestId(props), testID: "modal-overlay" }, children);
  const DialogContent = ({ children, ...props }: GenericProps) =>
    createElement(View, { ...withTestId(props), testID: "modal-content" }, children);
  const DialogSheetFrame = ({ children, ...props }: GenericProps) =>
    createElement(View, { ...withTestId(props), testID: "sheet-frame" }, children);
  const DialogSheetOverlay = ({ children, ...props }: GenericProps) =>
    createElement(View, { ...withTestId(props), testID: "sheet-overlay" }, children);
  const DialogSheet = Object.assign(
    ({ children, ...props }: GenericProps) =>
      createElement(View, { ...withTestId(props), testID: "modal-sheet" }, children),
    { Frame: DialogSheetFrame, Overlay: DialogSheetOverlay }
  );
  const DialogAdaptContents = () => null;
  const DialogAdapt = Object.assign(
    ({ children }: GenericProps) => createElement(View, null, children),
    { Contents: DialogAdaptContents }
  );

  const Dialog = Object.assign(
    ({
      open,
      onOpenChange,
      children,
    }: GenericProps & { open?: boolean; onOpenChange?: (open: boolean) => void }) =>
      open
        ? createElement(
            View,
            { testID: "modal-dialog", onDismiss: () => onOpenChange?.(false) },
            children
          )
        : null,
    {
      Overlay: DialogOverlay,
      Content: DialogContent,
      Adapt: DialogAdapt,
      Sheet: DialogSheet,
    }
  );

  const styled = <P extends GenericProps>(
    BaseComponent: ComponentType<P>,
    _styles?: Record<string, unknown>
  ) => {
    const StyledComponent = (props: P) => createElement(BaseComponent, props);
    StyledComponent.displayName = `Styled(${BaseComponent.displayName ?? (BaseComponent.name || "Component")})`;
    return StyledComponent;
  };

  const TamaguiProvider = ({ children }: { children?: ReactNode }) =>
    createElement(View, null, children);

  return {
    Button,
    Dialog,
    Form,
    Image,
    Input,
    Label,
    Stack,
    Switch,
    TamaguiProvider,
    Text: TamaguiText,
    XStack,
    YStack,
    createTamagui: <T,>(cfg: T): T => cfg,
    styled,
  };
});

vi.mock("@tamagui/lucide-icons", () => {
  const Icon = ({ testID }: { testID?: string }) => createElement(View, { testID });
  return {
    ArrowDown: Icon,
    ArrowUpRight: Icon,
    Repeat: Icon,
    Wallet: Icon,
    X: Icon,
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
  createURL: vi.fn((path: string) => `umami://${path}`),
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
