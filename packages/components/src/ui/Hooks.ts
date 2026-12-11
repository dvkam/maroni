import { type RefObject, useCallback, useEffect, useState } from "react";

import { type BreakpointKey, useBreakpoint } from "./breakpoints";
import { resolveResponsive } from "./styleProps";

export type UseDisclosureProps = {
  defaultIsOpen?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
  onOpen?: () => void;
};

export type UseDisclosureReturn = {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onToggle: () => void;
};

export const useDisclosure = (props: UseDisclosureProps = {}): UseDisclosureReturn => {
  const {
    defaultIsOpen = false,
    isOpen: controlledIsOpen,
    onClose: onCloseProp,
    onOpen: onOpenProp,
  } = props;
  const [uncontrolledIsOpen, setUncontrolledIsOpen] = useState(defaultIsOpen);
  const isControlled = controlledIsOpen !== undefined;
  const isOpen = isControlled ? controlledIsOpen : uncontrolledIsOpen;

  const onOpen = useCallback(() => {
    if (!isControlled) {
      setUncontrolledIsOpen(true);
    }
    onOpenProp?.();
  }, [isControlled, onOpenProp]);

  const onClose = useCallback(() => {
    if (!isControlled) {
      setUncontrolledIsOpen(false);
    }
    onCloseProp?.();
  }, [isControlled, onCloseProp]);

  const onToggle = useCallback(() => {
    if (isOpen) {
      onClose();
    } else {
      onOpen();
    }
  }, [isOpen, onClose, onOpen]);

  return { isOpen, onOpen, onClose, onToggle };
};

/**
 * The value for the window's breakpoint, by the rule of responsive props (resolveResponsive).
 * The component re-renders when the window crosses a breakpoint, not on every resize.
 */
export const useBreakpointValue = <T>(
  values: Partial<Record<BreakpointKey, T>> | T[]
): T | undefined => {
  const breakpoint = useBreakpoint();
  return resolveResponsive<T>(values, breakpoint);
};

export const useMediaQuery = (query: string | string[]): boolean[] => {
  const queryKey = Array.isArray(query) ? query.join("\0") : query;

  const [matches, setMatches] = useState<boolean[]>(() => {
    const queries = queryKey.split("\0");
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return queries.map(() => false);
    }
    return queries.map(q => window.matchMedia(q).matches);
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const queries = queryKey.split("\0");
    const mediaQueryLists = queries.map(q => window.matchMedia(q));
    const update = () => setMatches(mediaQueryLists.map(mql => mql.matches));
    update();

    for (const mql of mediaQueryLists) {
      mql.addEventListener("change", update);
    }
    return () => {
      for (const mql of mediaQueryLists) {
        mql.removeEventListener("change", update);
      }
    };
  }, [queryKey]);

  return matches;
};

export const useOutsideClick = ({
  ref,
  handler,
  enabled = true,
}: {
  ref: RefObject<HTMLElement | null>;
  handler?: (event: MouseEvent | TouchEvent) => void;
  enabled?: boolean;
}) => {
  useEffect(() => {
    if (!enabled || !handler) {
      return undefined;
    }
    const listener = (event: MouseEvent | TouchEvent) => {
      const el = ref.current;
      if (!el || (event.target instanceof Node && el.contains(event.target))) {
        return;
      }
      handler(event);
    };
    document.addEventListener("mousedown", listener);
    document.addEventListener("touchstart", listener);
    return () => {
      document.removeEventListener("mousedown", listener);
      document.removeEventListener("touchstart", listener);
    };
  }, [ref, handler, enabled]);
};

export type UseCheckboxGroupProps = {
  value?: (string | number)[];
  defaultValue?: (string | number)[];
  onChange?: (value: (string | number)[]) => void;
  isDisabled?: boolean;
};

export type UseCheckboxGroupReturn = {
  value: (string | number)[];
  setValue: (next: (string | number)[]) => void;
  onChange: (eventOrValue: React.ChangeEvent<HTMLInputElement> | string | number) => void;
  getCheckboxProps: (props?: {
    value?: string | number | undefined;
    isDisabled?: boolean | undefined;
  }) => {
    isChecked: boolean;
    isDisabled?: boolean | undefined;
    value?: string | number | undefined;
    onChange: (eventOrValue: React.ChangeEvent<HTMLInputElement> | string | number) => void;
  };
};

export const useCheckboxGroup = (props: UseCheckboxGroupProps = {}): UseCheckboxGroupReturn => {
  const { value: controlledValue, defaultValue = [], onChange: onChangeProp, isDisabled } = props;
  const [internalValue, setInternalValue] = useState<(string | number)[]>(defaultValue);
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : internalValue;

  const setValue = useCallback(
    (next: (string | number)[]) => {
      if (!isControlled) {
        setInternalValue(next);
      }
      onChangeProp?.(next);
    },
    [isControlled, onChangeProp]
  );

  const onChange = useCallback(
    (eventOrValue: React.ChangeEvent<HTMLInputElement> | string | number) => {
      const targetVal = typeof eventOrValue === "object" ? eventOrValue.target.value : eventOrValue;
      const exists = value.some(v => String(v) === String(targetVal));
      const next = exists
        ? value.filter(v => String(v) !== String(targetVal))
        : [...value, targetVal];
      setValue(next);
    },
    [value, setValue]
  );

  const getCheckboxProps = useCallback(
    (
      itemProps: { value?: string | number | undefined; isDisabled?: boolean | undefined } = {}
    ) => ({
      value: itemProps.value,
      isChecked:
        itemProps.value !== undefined && value.some(v => String(v) === String(itemProps.value)),
      isDisabled: itemProps.isDisabled ?? isDisabled,
      onChange: (eventOrValue: React.ChangeEvent<HTMLInputElement> | string | number) => {
        if (typeof eventOrValue === "string" || typeof eventOrValue === "number") {
          onChange(eventOrValue);
        } else if (itemProps.value !== undefined) {
          onChange(itemProps.value);
        } else {
          onChange(eventOrValue);
        }
      },
    }),
    [value, isDisabled, onChange]
  );

  return { value, setValue, onChange, getCheckboxProps };
};
