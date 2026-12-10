import { type StyleProps } from "@maroni/components/ui";

export type BaseProps = {
  isDisabled?: boolean;
  isLoading?: boolean;
  inputName?: string;
  allowUnknown: boolean;
  label: string;
  // do not set the actual input value to an empty string when the user selects an unknown address or in the mid of typing
  // this is useful when the input is used as a select box
  // it is assumed that there is at least one valid suggestion present and one of them is selected
  keepValid?: boolean;
  onUpdate?: (value: string) => void;
  style?: StyleProps;
  size?: "default" | "short";
  hideBalance?: boolean; // defaults to false
};
