import { Menu as BaseMenu } from "@base-ui/react/menu";
import {
  type ButtonHTMLAttributes,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useState,
} from "react";

import styles from "./styles/ui.module.css";
import { type StyleProps, type ThemingProps, splitStyleProps, withStyledClass } from "./styleProps";

type MenuContextValue = {
  open: boolean;
  setOpen: (next: boolean) => void;
  toggle: () => void;
  closeOnSelect: boolean;
};

const MenuContext = createContext<MenuContextValue>({
  open: false,
  setOpen: () => {},
  toggle: () => {},
  closeOnSelect: true,
});

export type MenuProps = {
  isOpen?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  closeOnSelect?: boolean;
  children: ReactNode;
};

export const Menu = ({
  isOpen: controlledOpen,
  onOpen,
  onClose,
  closeOnSelect = true,
  children,
}: MenuProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setInternalOpen(next);
      }
      if (next) {
        onOpen?.();
      } else {
        onClose?.();
      }
    },
    [isControlled, onOpen, onClose]
  );

  const toggle = useCallback(() => {
    setOpen(!open);
  }, [open, setOpen]);

  return (
    <MenuContext value={{ open, setOpen, toggle, closeOnSelect }}>
      <BaseMenu.Root
        modal={false}
        onOpenChange={(next, details) => {
          if (details.reason === "trigger-press") {
            return;
          }
          setOpen(next);
        }}
        open={open}
      >
        {children}
      </BaseMenu.Root>
    </MenuContext>
  );
};

export type MenuButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color"> &
  StyleProps &
  ThemingProps & {
    as?: ElementType;
    rightIcon?: ReactNode;
    leftIcon?: ReactNode;
    isDisabled?: boolean;
  };

export const MenuButton = forwardRef<HTMLButtonElement, MenuButtonProps>(function MenuButton(
  {
    as: _as,
    leftIcon,
    rightIcon,
    isDisabled,
    disabled,
    variant: _variant,
    size: _size,
    className,
    children,
    onClick,
    ...props
  },
  ref
) {
  const { toggle } = useContext(MenuContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseMenu.Trigger
      ref={ref}
      className={withStyledClass(styles["button"] ?? "", hasStyledClass, className)}
      disabled={isDisabled ?? disabled}
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented && !(isDisabled ?? disabled)) {
          toggle();
        }
      }}
      style={style}
      {...dataAttrs}
      {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {leftIcon}
      {children}
      {rightIcon}
    </BaseMenu.Trigger>
  );
});

export type MenuListProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const MenuList = forwardRef<HTMLDivElement, MenuListProps>(function MenuList(
  { className, children, ...props },
  ref
) {
  const { open } = useContext(MenuContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseMenu.Portal keepMounted>
      <BaseMenu.Positioner
        className={styles["menuPositioner"]}
        style={open ? undefined : { pointerEvents: "auto" }}
      >
        <BaseMenu.Popup
          ref={ref}
          className={withStyledClass(styles["menuList"] ?? "", hasStyledClass, className)}
          style={style}
          {...dataAttrs}
          {...(rest as HTMLAttributes<HTMLDivElement>)}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
});

export type MenuItemProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> &
  StyleProps & {
    isDisabled?: boolean;
    icon?: ReactNode;
    value?: string | number;
  };

export const MenuItem = forwardRef<HTMLDivElement, MenuItemProps>(function MenuItem(
  { isDisabled, icon, value: _value, className, children, onClick, ...props },
  ref
) {
  const { setOpen, closeOnSelect } = useContext(MenuContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseMenu.Item
      ref={ref}
      className={withStyledClass(styles["menuItem"] ?? "", hasStyledClass, className)}
      disabled={isDisabled}
      onClick={event => {
        onClick?.(event);
        if (!isDisabled && closeOnSelect) {
          setOpen(false);
        }
      }}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {icon}
      {children}
    </BaseMenu.Item>
  );
});
