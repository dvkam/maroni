import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { CheckboxGroup as BaseCheckboxGroup } from "@base-ui/react/checkbox-group";
import { Radio as BaseRadio } from "@base-ui/react/radio";
import { RadioGroup as BaseRadioGroup } from "@base-ui/react/radio-group";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import {
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type ReactNode,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

const createCheckboxTarget = (
  checked: boolean,
  name?: string,
  value?: string
): HTMLInputElement => {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.name = name ?? "";
  if (value !== undefined) {
    input.value = value;
  }
  return input;
};

const createInputChangeEvent = (
  target: HTMLInputElement,
  nativeEvent: Event
): ChangeEvent<HTMLInputElement> => ({
  nativeEvent,
  currentTarget: target,
  target,
  bubbles: nativeEvent.bubbles,
  cancelable: nativeEvent.cancelable,
  defaultPrevented: nativeEvent.defaultPrevented,
  eventPhase: nativeEvent.eventPhase,
  isTrusted: nativeEvent.isTrusted,
  timeStamp: nativeEvent.timeStamp,
  type: "change",
  preventDefault: () => nativeEvent.preventDefault(),
  isDefaultPrevented: () => nativeEvent.defaultPrevented,
  stopPropagation: () => nativeEvent.stopPropagation(),
  isPropagationStopped: () => false,
  persist: () => {},
});

const createInputFocusEvent = (
  target: HTMLInputElement,
  event: FocusEvent<HTMLElement>
): FocusEvent<HTMLInputElement> => ({
  nativeEvent: event.nativeEvent,
  currentTarget: target,
  target,
  relatedTarget: event.relatedTarget,
  bubbles: event.bubbles,
  cancelable: event.cancelable,
  defaultPrevented: event.defaultPrevented,
  eventPhase: event.eventPhase,
  isTrusted: event.isTrusted,
  timeStamp: event.timeStamp,
  type: event.type,
  preventDefault: () => event.preventDefault(),
  isDefaultPrevented: () => event.isDefaultPrevented(),
  stopPropagation: () => event.stopPropagation(),
  isPropagationStopped: () => event.isPropagationStopped(),
  persist: () => event.persist(),
});

import styles from "./styles/ui.module.css";
import {
  type StyleProps,
  type ThemingProps,
  cx,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

// ============================================================================
// Checkbox & CheckboxGroup (Base UI)
// ============================================================================

export type CheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size" | "color" | "onChange"
> &
  StyleProps &
  ThemingProps & {
    isChecked?: boolean;
    defaultChecked?: boolean;
    isDisabled?: boolean;
    isInvalid?: boolean;
    isRequired?: boolean;
    isIndeterminate?: boolean;
    onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
    spacing?: string | number;
    iconColor?: string;
    iconSize?: string;
    children?: ReactNode;
  };

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  {
    isChecked,
    checked,
    defaultChecked,
    isDisabled,
    disabled,
    isInvalid: _isInvalid,
    isRequired,
    required,
    isIndeterminate,
    onChange,
    onBlur,
    name,
    value,
    id,
    size: _size,
    variant: _variant,
    spacing: _spacing,
    iconColor: _iconColor,
    iconSize: _iconSize,
    className,
    children,
    ...props
  },
  ref
) {
  const [internalChecked, setInternalChecked] = useState(Boolean(defaultChecked));
  const controlledChecked = isChecked ?? checked;
  const isControlled = controlledChecked !== undefined;
  const currentChecked = isControlled ? controlledChecked : internalChecked;
  const isDis = Boolean(isDisabled ?? disabled);

  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  return (
    <label
      className={withStyledClass(styles["checkLabel"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      <BaseCheckbox.Root
        checked={currentChecked}
        className={styles["checkboxControl"]}
        disabled={isDis}
        id={id}
        indeterminate={isIndeterminate}
        inputRef={ref}
        name={name}
        onBlur={
          onBlur
            ? event => {
                const target = createCheckboxTarget(
                  currentChecked,
                  name,
                  value !== undefined ? String(value) : ""
                );
                onBlur(createInputFocusEvent(target, event));
              }
            : undefined
        }
        onCheckedChange={(nextChecked, details) => {
          if (!isControlled) {
            setInternalChecked(nextChecked);
          }
          if (onChange) {
            const target = createCheckboxTarget(
              nextChecked,
              name,
              value !== undefined ? String(value) : ""
            );
            onChange(createInputChangeEvent(target, details.event));
          }
        }}
        required={isRequired ?? required}
        value={value !== undefined ? String(value) : undefined}
      >
        <BaseCheckbox.Indicator>
          <svg
            fill="none"
            height="12"
            stroke="currentColor"
            strokeWidth="2.5"
            viewBox="0 0 12 12"
            width="12"
          >
            <path d="M2 6l3 3 5-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </BaseCheckbox.Indicator>
      </BaseCheckbox.Root>
      {children !== undefined && <span>{children}</span>}
    </label>
  );
});

export type CheckboxGroupProps = {
  value?: (string | number)[];
  defaultValue?: (string | number)[];
  onChange?: (value: (string | number)[]) => void;
  isDisabled?: boolean;
  children?: ReactNode;
};

export const CheckboxGroup = ({
  value,
  defaultValue,
  onChange,
  isDisabled,
  children,
}: CheckboxGroupProps) => (
  <BaseCheckboxGroup
    defaultValue={defaultValue?.map(String)}
    disabled={isDisabled}
    onValueChange={next => onChange?.(next)}
    value={value?.map(String)}
  >
    {children}
  </BaseCheckboxGroup>
);

// ============================================================================
// Radio & RadioGroup (Base UI)
// ============================================================================

type RadioGroupContextValue = {
  value?: string | undefined;
  onChange?: (value: string) => void;
  name?: string | undefined;
  isDisabled?: boolean | undefined;
};

const RadioGroupContext = createContext<RadioGroupContextValue>({});

export type RadioGroupProps = Omit<React.HTMLAttributes<HTMLDivElement>, "color" | "onChange"> &
  StyleProps & {
    value?: string;
    defaultValue?: string;
    onChange?: (nextValue: string) => void;
    name?: string;
    isDisabled?: boolean;
  };

export const RadioGroup = forwardRef<HTMLDivElement, RadioGroupProps>(function RadioGroup(
  {
    value: controlledValue,
    defaultValue,
    onChange,
    name,
    isDisabled,
    className,
    children,
    ...props
  },
  ref
) {
  const [internalValue, setInternalValue] = useState<string | undefined>(defaultValue);
  const isControlled = controlledValue !== undefined;
  const currentValue = isControlled ? controlledValue : internalValue;

  const handleChange = useCallback(
    (next: string) => {
      if (!isControlled) {
        setInternalValue(next);
      }
      onChange?.(next);
    },
    [isControlled, onChange]
  );

  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const contextValue = useMemo(
    () => ({ value: currentValue, onChange: handleChange, name, isDisabled }),
    [currentValue, handleChange, name, isDisabled]
  );

  return (
    <RadioGroupContext value={contextValue}>
      <BaseRadioGroup
        ref={ref}
        className={withStyledClass("", hasStyledClass, className)}
        disabled={isDisabled}
        name={name}
        onValueChange={val => handleChange(val)}
        style={style}
        value={currentValue}
        {...dataAttrs}
        {...rest}
      >
        {children}
      </BaseRadioGroup>
    </RadioGroupContext>
  );
});

export type RadioProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size" | "color" | "onChange"
> &
  StyleProps &
  ThemingProps & {
    value?: string;
    isChecked?: boolean;
    isDisabled?: boolean;
    isInvalid?: boolean;
    spacing?: string | number;
    onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
    children?: ReactNode;
  };

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  {
    value = "",
    isChecked,
    checked,
    isDisabled,
    disabled,
    isInvalid: _isInvalid,
    onChange,
    onBlur,
    name,
    id,
    size: _size,
    variant: _variant,
    spacing: _spacing,
    className,
    children,
    ...props
  },
  ref
) {
  const group = useContext(RadioGroupContext);
  const isDis = Boolean(isDisabled ?? disabled ?? group.isDisabled);
  const isSelected =
    isChecked ?? checked ?? (group.value !== undefined ? group.value === value : false);
  const effectiveName = name ?? group.name;

  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  return (
    <label
      className={withStyledClass(styles["checkLabel"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      <BaseRadio.Root
        className={styles["radioControl"]}
        disabled={isDis}
        inputRef={ref}
        value={value}
      >
        <BaseRadio.Indicator className={styles["radioDot"]} />
      </BaseRadio.Root>
      <input
        checked={isSelected}
        className={styles["srOnly"]}
        disabled={isDis}
        id={id}
        name={effectiveName}
        onBlur={onBlur}
        onChange={event => {
          group.onChange?.(value);
          onChange?.(event);
        }}
        type="radio"
        value={value}
      />
      {children !== undefined && (
        <span style={{ width: "100%", display: "flex", justifyContent: "space-between" }}>
          {children}
        </span>
      )}
    </label>
  );
});

// ============================================================================
// Switch (Base UI)
// ============================================================================

export type SwitchProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size" | "color" | "onChange"
> &
  StyleProps &
  ThemingProps & {
    isChecked?: boolean;
    defaultChecked?: boolean;
    isDisabled?: boolean;
    onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
    /**
     * Shown before the switch, inside its label, so pressing anywhere on it toggles the switch.
     * Name the switch with `aria-labelledby` when this holds more than the name.
     */
    children?: ReactNode;
  };

export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  {
    isChecked,
    checked,
    defaultChecked,
    isDisabled,
    disabled,
    onChange,
    onBlur,
    name,
    id,
    variant,
    size: _size,
    className,
    children,
    ...props
  },
  ref
) {
  const [internalChecked, setInternalChecked] = useState(Boolean(defaultChecked));
  const controlledChecked = isChecked ?? checked;
  const isControlled = controlledChecked !== undefined;
  const currentChecked = isControlled ? controlledChecked : internalChecked;
  const isDis = Boolean(isDisabled ?? disabled);

  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const {
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    "aria-describedby": ariaDescribedBy,
    ...labelRest
  } = rest as React.LabelHTMLAttributes<HTMLLabelElement>;

  return (
    <label
      className={withStyledClass(styles["checkLabel"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...labelRest}
    >
      {children}
      <BaseSwitch.Root
        aria-describedby={ariaDescribedBy}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        checked={currentChecked}
        className={cx(styles["switchRoot"], variant && styles[`switchVariant_${variant}`])}
        disabled={isDis}
        id={id}
        inputRef={ref}
        name={name}
        onBlur={
          onBlur
            ? event => {
                const target = createCheckboxTarget(currentChecked, name);
                onBlur(createInputFocusEvent(target, event));
              }
            : undefined
        }
        onCheckedChange={(nextChecked, details) => {
          if (!isControlled) {
            setInternalChecked(nextChecked);
          }
          if (onChange) {
            const target = createCheckboxTarget(nextChecked, name);
            onChange(createInputChangeEvent(target, details.event));
          }
        }}
      >
        <BaseSwitch.Thumb className={styles["switchThumb"]} />
      </BaseSwitch.Root>
    </label>
  );
});
