import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import {
  type ButtonHTMLAttributes,
  type ElementType,
  type HTMLAttributes,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import styles from "./styles/ui.module.css";
import {
  type StyleProps,
  type ThemingProps,
  cx,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

export type TabsContextValue = {
  selectedIndex: number;
  setSelectedIndex: (index: number) => void;
  variant?: string | undefined;
  isFitted?: boolean | undefined;
  isLazy?: boolean | undefined;
};

const TabsContext = createContext<TabsContextValue>({
  selectedIndex: 0,
  setSelectedIndex: () => {},
});

export const useTabsContext = (): TabsContextValue => useContext(TabsContext);

export type TabsProps = Omit<HTMLAttributes<HTMLDivElement>, "color" | "onChange"> &
  StyleProps &
  ThemingProps & {
    index?: number;
    defaultIndex?: number;
    onChange?: (index: number) => void;
    isFitted?: boolean;
    isLazy?: boolean;
    orientation?: "horizontal" | "vertical";
  };

export const Tabs = forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  {
    index: controlledIndex,
    defaultIndex = 0,
    onChange,
    variant,
    size: _size,
    isFitted,
    isLazy,
    orientation = "horizontal",
    className,
    children,
    ...props
  },
  ref
) {
  const [internalIndex, setInternalIndex] = useState(defaultIndex);
  const isControlled = controlledIndex !== undefined;
  const selectedIndex = isControlled ? controlledIndex : internalIndex;

  const setSelectedIndex = useCallback(
    (next: number) => {
      if (!isControlled) {
        setInternalIndex(next);
      }
      onChange?.(next);
    },
    [isControlled, onChange]
  );

  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const contextValue = useMemo(
    () => ({ selectedIndex, setSelectedIndex, variant, isFitted, isLazy }),
    [selectedIndex, setSelectedIndex, variant, isFitted, isLazy]
  );

  return (
    <TabsContext value={contextValue}>
      <BaseTabs.Root
        ref={ref}
        className={withStyledClass(styles["tabsRoot"] ?? "", hasStyledClass, className)}
        onValueChange={value => {
          if (typeof value === "number") {
            setSelectedIndex(value);
          }
        }}
        orientation={orientation}
        style={style}
        value={selectedIndex}
        {...dataAttrs}
        {...rest}
      >
        {children}
      </BaseTabs.Root>
    </TabsContext>
  );
});

export type TabListProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const TabList = forwardRef<HTMLDivElement, TabListProps>(function TabList(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  return (
    <BaseTabs.List
      ref={ref}
      className={withStyledClass(styles["tabList"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </BaseTabs.List>
  );
});

export type TabProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color"> &
  StyleProps & {
    as?: ElementType;
    to?: string;
    isDisabled?: boolean;
    index: number;
  };

export const Tab = forwardRef<HTMLButtonElement, TabProps>(function Tab(
  { as: Component, isDisabled, disabled, index, className, children, ...props },
  ref
) {
  const { isFitted } = useTabsContext();
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  if (Component !== undefined) {
    return (
      <Component
        ref={ref}
        className={withStyledClass(styles["tab"] ?? "", hasStyledClass, className)}
        role="tab"
        style={{ ...(isFitted ? { flex: 1 } : {}), ...style }}
        {...dataAttrs}
        {...rest}
      >
        {children}
      </Component>
    );
  }

  return (
    <BaseTabs.Tab
      ref={ref}
      className={withStyledClass(styles["tab"] ?? "", hasStyledClass, className)}
      disabled={isDisabled ?? disabled}
      style={{ ...(isFitted ? { flex: 1 } : {}), ...style }}
      value={index}
      {...dataAttrs}
      {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {children}
    </BaseTabs.Tab>
  );
});

export type TabPanelsProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const TabPanels = forwardRef<HTMLDivElement, TabPanelsProps>(function TabPanels(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(cx(styles["box"]), hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </div>
  );
});

export type TabPanelProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> &
  StyleProps & {
    index: number;
  };

export const TabPanel = forwardRef<HTMLDivElement, TabPanelProps>(function TabPanel(
  { index, className, children, ...props },
  ref
) {
  const { isLazy } = useTabsContext();
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseTabs.Panel
      ref={ref}
      className={withStyledClass(styles["tabPanel"] ?? "", hasStyledClass, className)}
      keepMounted={!isLazy}
      style={style}
      value={index}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </BaseTabs.Panel>
  );
});
