import {
  Drawer,
  DrawerContent,
  DrawerOverlay,
  Modal,
  type ModalActions,
  ModalOverlay,
  type ThemingProps,
} from "../../ui";
import {
  type PropsWithChildren,
  type ReactElement,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RemoveScroll } from "react-remove-scroll";

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const deepCloneValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(deepCloneValue);
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, deepCloneValue(item)])
    );
  }
  return value;
};

const deepCloneRecord = (record: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(record).map(([key, item]) => [key, deepCloneValue(item)]));

export const deepMerge = (
  target: Record<string, unknown>,
  source: Record<string, unknown>
): Record<string, unknown> => {
  for (const [key, value] of Object.entries(source)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    if (value === undefined && key in target) {
      continue;
    }
    const existing = target[key];
    if (isPlainObject(existing) && isPlainObject(value)) {
      deepMerge(existing, value);
    } else {
      target[key] = value;
    }
  }
  return target;
};

type OpenWithProps = ThemingProps & {
  onClose?: () => void | Promise<void>;
  closeOnEsc?: boolean;
  closeOnOverlayClick?: boolean;
  canBeOverridden?: boolean;
  /** "none" for a modal that appears and goes at once, without a transition. */
  motionPreset?: "none";
  /**
   * A stable name for what is being opened, for code that needs to know which modal or
   * drawer is on screen. Component names are not usable for that: minification changes them.
   */
  modalId?: string;
};

interface DynamicDisclosureContextType {
  openWith: (content: ReactElement, props?: OpenWithProps) => Promise<void>;
  onClose: () => void;
  isOpen: boolean;
  /** The `modalId` of what is open, "open" when it was opened without one, null when closed. */
  activeModalId: string | null;
  goBack: () => void;
  goToIndex: (index: number) => void;
  hasPrevious: boolean;
  canBeOverridden: boolean;
  formValues: Record<string, unknown>;
  allFormValues: RefObject<Record<string, unknown>>;
}

const defaultContextValue = {
  openWith: async () => {},
  onClose: () => {},
  goBack: () => {},
  goToIndex: () => {},
  isOpen: false,
  activeModalId: null,
  hasPrevious: false,
  canBeOverridden: false,
  formValues: {},
  allFormValues: { current: {} },
};

/**
 * You need to wrap the app into `DynamicDisclosureProvider` and then
 * use it in components as `useDynamicModalContext` to interact with the modal.
 */
export const DynamicModalContext = createContext<DynamicDisclosureContextType>(defaultContextValue);
export const DynamicDrawerContext =
  createContext<DynamicDisclosureContextType>(defaultContextValue);

/* istanbul ignore next */
export const useDynamicModalContext = () => useContext(DynamicModalContext);
/* istanbul ignore next */
export const useDynamicDrawerContext = () => useContext(DynamicDrawerContext);

type DisclosureStackItem = {
  content: ReactElement;
  props: ThemingProps & {
    onClose: () => void;
    closeOnEsc?: boolean;
    closeOnOverlayClick?: boolean;
    canBeOverridden?: boolean; // protects WalletConnect and Beacon modals from being overriden
    motionPreset?: "none";
  };
  modalId: string | undefined;
  formValues: Record<string, unknown>;
};

const noop = () => {};

/**
 * It's easier to have just one global place where you can put a modal
 * and open it from anywhere in the app instead of including a modal related
 * code in each place where it's used. Sometimes, it's even a problem because we
 * need to have a modal next to a button that was created in a loop (e.g. lots of unused data).
 *
 * This hook solves this problem. It wraps the whole app in a context provider so that any
 * component can open a modal from anywhere in the app using the `openWith` function.
 * This hook should be used only once in the app. You place the modal wrapper and then
 * use the `openWith` provided by the `DynamicDisclosureContext` in components.
 *
 */
export const useDynamicDisclosure = () => {
  const [stack, setStack] = useState<DisclosureStackItem[]>([]);

  const openWith = useCallback(
    async (content: ReactElement, { modalId, ...props }: OpenWithProps = {}) => {
      const onClose = () => {
        setStack([]);
        void props.onClose?.();
      };

      setStack(prev => [
        ...prev,
        {
          content,
          // The id is kept apart from the props, which go to the modal or drawer element.
          props: { ...props, onClose },
          modalId,
          formValues: {},
        },
      ]);

      return Promise.resolve();
    },
    []
  );

  const goBack = useCallback(() => {
    setStack(prev => prev.slice(0, -1));
  }, []);

  const goToIndex = useCallback((index = -1) => {
    setStack(prev =>
      index >= 0 && index < prev.length ? prev.slice(0, index + 1) : prev.slice(0, -1)
    );
  }, []);

  const currentItem = stack.at(-1) ?? null;

  // Note: be careful not to use the same form input names
  // otherwise, the values will be overwritten with the ones from the latest form
  const allFormValues = useMemo<RefObject<Record<string, unknown>>>(() => {
    const merged = stack
      .map(item => item.formValues)
      .reduce<Record<string, unknown>>((acc, curr) => deepMerge(acc, deepCloneRecord(curr)), {});
    return { current: merged };
  }, [stack]);

  return {
    isOpen: !!currentItem,
    activeModalId: currentItem === null ? null : (currentItem.modalId ?? "open"),
    onClose: currentItem?.props.onClose ?? noop,
    openWith,
    goBack,
    goToIndex,
    content: currentItem?.content,
    props: currentItem?.props ?? {},
    formValues: currentItem?.formValues ?? {},
    hasPrevious: stack.length > 1,
    allFormValues,
    canBeOverridden: !!currentItem?.props.canBeOverridden,
    closeOnOverlayClick: !!currentItem?.props.closeOnOverlayClick,
  };
};

export const useDynamicModal = () => {
  const disclosure = useDynamicDisclosure();

  const { isOpen, props, content, onClose, closeOnOverlayClick } = disclosure;
  const actionsRef = useRef<ModalActions>(null);

  // The popup is part of the content, which leaves the page in the same render that closes the
  // modal. Base UI then has no exit animation to wait for and would keep the closed modal's
  // portal in the page for good, where it comes before any drawer opened later: the next modal,
  // rendered into that portal, would open behind the drawer and be hidden along with the rest of
  // the page. Ending the close here lets every opening get a fresh portal at the end of the page.
  useLayoutEffect(() => {
    if (!isOpen) {
      actionsRef.current?.unmount();
    }
  }, [isOpen]);

  return {
    ...disclosure,
    content: (
      <Modal
        actionsRef={actionsRef}
        autoFocus={false}
        blockScrollOnMount={false}
        closeOnOverlayClick={closeOnOverlayClick}
        isCentered
        isOpen={isOpen}
        motionPreset="slideInBottom"
        onClose={onClose}
        {...props}
      >
        <ModalOverlay />
        <RemoveScroll enabled={isOpen}>{content}</RemoveScroll>
      </Modal>
    ),
  };
};

export const useDynamicDrawer = () => {
  const disclosure = useDynamicDisclosure();

  const { isOpen, content, props, onClose } = disclosure;

  return {
    ...disclosure,
    content: (
      <Drawer isOpen={isOpen} onClose={onClose} placement="right" {...props}>
        <DrawerOverlay />
        <DrawerContent>{content}</DrawerContent>
      </Drawer>
    ),
  };
};

export const DynamicDisclosureProvider = ({ children }: PropsWithChildren) => {
  const modalDisclosure = useDynamicModal();
  const drawerDisclosure = useDynamicDrawer();

  return (
    <DynamicModalContext value={modalDisclosure}>
      <DynamicDrawerContext value={drawerDisclosure}>
        {children}
        {drawerDisclosure.content}
        {modalDisclosure.content}
      </DynamicDrawerContext>
    </DynamicModalContext>
  );
};
