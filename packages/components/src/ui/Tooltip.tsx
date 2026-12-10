import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { type ReactElement, type ReactNode, isValidElement } from "react";

import styles from "./styles/ui.module.css";
import { type StyleProps, splitStyleProps, withStyledClass } from "./styleProps";

export type TooltipProps = StyleProps & {
  label?: ReactNode;
  children: ReactNode;
  isDisabled?: boolean;
  isOpen?: boolean;
  defaultIsOpen?: boolean;
  hasArrow?: boolean;
  placement?: string;
  openDelay?: number;
  closeDelay?: number;
  gutter?: number;
  className?: string;
};

const parseSide = (placement?: string): "top" | "bottom" | "left" | "right" => {
  const raw = placement?.split("-")[0];
  if (raw === "top" || raw === "bottom" || raw === "left" || raw === "right") {
    return raw;
  }
  return "bottom";
};

export const Tooltip = ({
  label,
  children,
  isDisabled,
  isOpen,
  hasArrow: _hasArrow,
  placement,
  openDelay = 200,
  closeDelay = 0,
  gutter = 8,
  className,
  ...props
}: TooltipProps) => {
  if (
    label === undefined ||
    label === null ||
    label === false ||
    label === "" ||
    isDisabled === true
  ) {
    return <>{children}</>;
  }

  const { style, dataAttrs, hasStyledClass } = splitStyleProps(props);

  return (
    <BaseTooltip.Root open={isOpen}>
      {isValidElement(children) ? (
        <BaseTooltip.Trigger
          closeDelay={closeDelay}
          data-maroni-control=""
          delay={openDelay}
          render={children as ReactElement}
        />
      ) : (
        <BaseTooltip.Trigger closeDelay={closeDelay} data-maroni-control="" delay={openDelay}>
          <span>{children}</span>
        </BaseTooltip.Trigger>
      )}
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          className={styles["tooltipPositioner"]}
          side={parseSide(placement)}
          sideOffset={gutter}
        >
          <BaseTooltip.Popup
            className={withStyledClass(styles["tooltipPopup"] ?? "", hasStyledClass, className)}
            role="tooltip"
            style={style}
            {...dataAttrs}
          >
            {label}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
};
