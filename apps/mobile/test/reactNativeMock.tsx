import { type ReactNode, type Ref, createElement, useImperativeHandle } from "react";

type HostProps = Record<string, unknown> & {
  children?: ReactNode;
  testID?: string | undefined;
  "data-testid"?: string | undefined;
};

const normalizeProps = (props: HostProps): Record<string, unknown> => {
  const { "data-testid": dataTestId, testID, ...rest } = props;
  if (testID !== undefined || dataTestId !== undefined) {
    return { ...rest, testID: testID ?? dataTestId };
  }
  return rest;
};

const makeHost = (name: string) => {
  const Component = ({ children, ...props }: HostProps) =>
    createElement(name, normalizeProps(props), children);
  Component.displayName = name;
  return Component;
};

export const View = makeHost("View");
export const Text = makeHost("Text");
export const TextInput = ({
  children,
  ref,
  ...props
}: HostProps & { ref?: Ref<{ focus: () => void; blur: () => void }> }) => {
  useImperativeHandle(ref, () => ({
    focus: () => undefined,
    blur: () => undefined,
  }));
  return createElement("TextInput", normalizeProps(props), children);
};
export const Image = makeHost("Image");
export const ScrollView = makeHost("ScrollView");
export const KeyboardAvoidingView = makeHost("KeyboardAvoidingView");
const makeAccessibleHost = (name: string) => {
  const Component = ({
    children,
    accessible = true,
    ...props
  }: HostProps & { accessible?: boolean }) =>
    createElement(name, normalizeProps({ ...props, accessible }), children);
  Component.displayName = name;
  return Component;
};

export const Pressable = makeAccessibleHost("View");
export const TouchableOpacity = makeAccessibleHost("View");
export const TouchableHighlight = makeAccessibleHost("View");
export const SafeAreaView = makeHost("View");
export const ActivityIndicator = makeHost("View");

export const Switch = ({
  value,
  onValueChange,
  ...props
}: HostProps & { value?: boolean; onValueChange?: (next: boolean) => void }) =>
  createElement("Switch", {
    ...normalizeProps(props),
    accessibilityRole: "switch",
    accessibilityState: { checked: Boolean(value) },
    value: Boolean(value),
    onValueChange,
    onPress: () => onValueChange?.(!value),
  });

export const Modal = ({ visible = true, children, ...props }: HostProps & { visible?: boolean }) =>
  visible ? createElement("Modal", normalizeProps(props), children) : null;

export const StyleSheet = {
  create: <T extends Record<string, unknown>>(styles: T): T => styles,
  flatten: <T,>(style: T): T => style,
  hairlineWidth: 1,
  absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  absoluteFillObject: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
};

export const Platform = {
  OS: "ios",
  Version: "18.0",
  select: <T,>(specifics: { ios?: T; android?: T; default?: T }): T | undefined =>
    specifics.ios ?? specifics.default ?? specifics.android,
};

export const Dimensions = {
  get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  addEventListener: () => ({ remove: () => undefined }),
};

export const Appearance = {
  getColorScheme: (): "light" | "dark" => "dark",
  addChangeListener: () => ({ remove: () => undefined }),
};

export const Linking = {
  openURL: () => Promise.resolve(true),
  canOpenURL: () => Promise.resolve(true),
  addEventListener: () => ({ remove: () => undefined }),
};

export const Alert = {
  alert: () => undefined,
};

export const Keyboard = {
  dismiss: () => undefined,
  addListener: () => ({ remove: () => undefined }),
};

export default {
  Alert,
  View,
  Text,
  TextInput,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Pressable,
  TouchableOpacity,
  TouchableHighlight,
  SafeAreaView,
  ActivityIndicator,
  Switch,
  Modal,
  StyleSheet,
  Platform,
  Dimensions,
  Appearance,
  Linking,
  Keyboard,
};
