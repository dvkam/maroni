import { type ButtonProps } from "@maroni/components/ui";
import { type ReactElement } from "react";

export type TMenuItem = {
  label: string;
  icon: ReactElement;
  onClick: () => Promise<void> | void;
  hasArrow?: boolean;
} & ButtonProps;

/** A row that is the label of a switch: pressing anywhere on it toggles the switch. */
export type TMenuSwitch = {
  kind: "switch";
  label: string;
  icon: ReactElement;
  description?: string;
  isChecked: boolean;
  isDisabled?: boolean;
  onChange: (checked: boolean) => void;
};

export type MenuItems = (TMenuItem | TMenuSwitch)[][];
