import {
  type CommandFailureCode,
  type CommandMeta,
  type CommandRegistry,
  type CommandResult,
} from "@maroni/core";

const controlAttribute = "data-maroni-control-id";
const hiddenSelector = '[hidden],[aria-hidden="true"],[inert],input[type="hidden"]';
const privateSelector = "[data-maroni-private]";
const editableSelector = 'input,textarea,select,[contenteditable]:not([contenteditable="false"])';
const controlSelector = [
  "a[href]",
  "area[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  "form",
  "audio[controls]",
  "video[controls]",
  '[contenteditable]:not([contenteditable="false"])',
  "[tabindex]",
  "[data-maroni-control]",
  ...[
    "button",
    "link",
    "checkbox",
    "combobox",
    "listbox",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "option",
    "radio",
    "searchbox",
    "slider",
    "spinbutton",
    "switch",
    "tab",
    "tablist",
    "textbox",
    "treeitem",
  ].map(role => `[role~="${role}"]`),
].join(",");

export type MaroniControl = {
  id: string;
  label: string;
  role: string;
  visible: boolean;
  enabled: boolean;
  checked?: boolean;
  selected?: boolean;
  expanded?: boolean;
};

/** A text file to choose in a file input. */
export type MaroniFile = { name: string; content: string; type?: string };

/** Modifier keys held down while a key is pressed, as a keyboard event names them. */
export type MaroniKeyModifiers = {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
};

export type MaroniUi = {
  list(): MaroniControl[];
  target(id: string): string | null;
  invoke(id: string): boolean;
  setValue(id: string, value: string): boolean;
  pressKey(id: string, key: string): boolean;
  /**
   * Presses and releases the primary pointer on a control. With no id the press lands on the
   * empty page, outside every control: what a person does to dismiss a popover, menu or overlay.
   */
  press(id?: string): boolean;
  /** Moves the pointer onto a control, or off it again when `hovered` is false. */
  hover(id: string, hovered?: boolean): boolean;
  /**
   * Presses a key that is not aimed at a control; it goes to whatever has focus. `modifiers`
   * holds keys such as Ctrl down for a shortcut like Ctrl+K.
   */
  pressGlobalKey(key: string, modifiers?: MaroniKeyModifiers): boolean;
  /** Chooses files in a file input, as the native file picker would. */
  setFiles(id: string, files: MaroniFile[]): boolean;
  /**
   * Scrolls a control into view, or to `top` pixels inside it. A null id scrolls the page.
   * A `top` beyond the content stops at the end.
   */
  scroll(id: string | null, top?: number): boolean;
};

/**
 * What `window.maroniApi.state()` returns: counters and flags that say where the app is, and
 * nothing that identifies the user. No addresses, balances, seed phrases, keys or passwords.
 */
export type MaroniStateSnapshot = {
  readonly network: string;
  readonly isReadOnlyNetwork: boolean;
  readonly isOnboarded: boolean;
  readonly accountCount: number;
  readonly batchCount: number;
  readonly vaultLocked: boolean;
  readonly activeModal: string | null;
};

export type MaroniStateListener = (snapshot: MaroniStateSnapshot) => void;

/** What an app connects to `window.maroniApi` once its store and command registry exist. */
export type MaroniCommandBusBinding = {
  readonly registry: Pick<CommandRegistry, "list" | "dispatchExternal">;
  readonly getSnapshot: () => MaroniStateSnapshot;
  readonly subscribe: (listener: MaroniStateListener) => () => void;
};

export type MaroniApi = MaroniUi & {
  /** The commands the app offers, including those whose code has not been loaded yet. */
  commands(): readonly CommandMeta[];
  /**
   * Runs a command by id. Unlike `invoke`, which clicks a control, this goes to the app's
   * command registry: the input is validated, and the user confirms a sensitive command first.
   */
  dispatch<TOutput = unknown>(id: string, input?: unknown): Promise<CommandResult<TOutput>>;
  state(): MaroniStateSnapshot;
  /**
   * Calls `listener` whenever the state changes. Returns a function that stops it. Something
   * that is not a function is not kept; the function returned for it does nothing.
   */
  subscribe(listener: MaroniStateListener): () => void;
};

const UNBOUND_SNAPSHOT: MaroniStateSnapshot = {
  network: "",
  isReadOnlyNetwork: false,
  isOnboarded: false,
  accountCount: 0,
  batchCount: 0,
  vaultLocked: true,
  activeModal: null,
};

// Primitives are converted; objects are not, because converting one runs its own code and
// the page would get whatever that code returned.
const isConvertible = (value: unknown): value is string | number | boolean | bigint =>
  typeof value === "string" ||
  typeof value === "number" ||
  typeof value === "boolean" ||
  typeof value === "bigint";

const toText = (value: unknown): string => (isConvertible(value) ? String(value) : "");

const toCount = (value: unknown): number => {
  const count = isConvertible(value) ? Number(value) : 0;
  return Number.isFinite(count) ? count : 0;
};

const toFlag = (value: unknown): boolean => Boolean(value);

const toModal = (value: unknown): string | null => (isConvertible(value) ? String(value) : null);

// Only the seven fields leave the app, whatever else a binding's snapshot object carries, and
// each as a primitive, so the page never holds a reference into the app's state.
const projectSnapshot = (snapshot: MaroniStateSnapshot): MaroniStateSnapshot =>
  Object.freeze({
    network: toText(snapshot.network),
    isReadOnlyNetwork: toFlag(snapshot.isReadOnlyNetwork),
    isOnboarded: toFlag(snapshot.isOnboarded),
    accountCount: toCount(snapshot.accountCount),
    batchCount: toCount(snapshot.batchCount),
    vaultLocked: toFlag(snapshot.vaultLocked),
    activeModal: toModal(snapshot.activeModal),
  });

const commandFailure = (code: CommandFailureCode, message: string): CommandResult<never> => ({
  ok: false,
  code,
  message,
});

const isListener = (value: unknown): value is MaroniStateListener => typeof value === "function";

// What `subscribe` returns for something it did not keep: there is nothing to stop.
const stopNothing = (): void => undefined;

// A listener is the page's code. What it throws is thrown again from a timer, so it shows up as
// an uncaught error in the page and not inside the app's store update that called the listener.
const reportLater = (host: Window, error: unknown) => {
  host.setTimeout(() => {
    throw error;
  }, 0);
};

// `window.maroniApi` is frozen when the page starts, before the app has a store or a command
// registry. Its command methods therefore read from this slot, which the app fills later.
// Listeners are kept per window, so one added before the app attached is not lost.
type CommandBusSlot = {
  binding: MaroniCommandBusBinding | undefined;
  detach: (() => void) | undefined;
  readonly listeners: Set<MaroniStateListener>;
};

const commandBusSlots = new WeakMap<Window, CommandBusSlot>();

const commandBusSlot = (host: Window): CommandBusSlot => {
  let slot = commandBusSlots.get(host);
  if (slot === undefined) {
    slot = { binding: undefined, detach: undefined, listeners: new Set() };
    commandBusSlots.set(host, slot);
  }
  return slot;
};

/**
 * Connects an app's command registry and state to `window.maroniApi`. Returns a function that
 * disconnects it again, which leaves the API in place with no commands and an empty state.
 */
export const attachMaroniCommandBus = (
  host: Window,
  binding: MaroniCommandBusBinding
): (() => void) => {
  const slot = commandBusSlot(host);
  slot.detach?.();
  slot.binding = binding;
  // This runs inside the app's store update, so nothing may throw out of it.
  slot.detach = binding.subscribe(snapshot => {
    let projected: MaroniStateSnapshot;
    try {
      projected = projectSnapshot(snapshot);
    } catch (error) {
      reportLater(host, error);
      return;
    }
    // The listeners as they are now: one added during this pass waits for the next change, and
    // one removed during it is not called.
    const current = [...slot.listeners];
    for (const listener of current) {
      if (slot.listeners.has(listener)) {
        try {
          listener(projected);
        } catch (error) {
          reportLater(host, error);
        }
      }
    }
  });
  return () => {
    if (slot.binding !== binding) {
      return;
    }
    slot.detach?.();
    slot.binding = undefined;
    slot.detach = undefined;
  };
};

const getRole = (element: Element): string => {
  const role = element.getAttribute("role");
  if (role !== null && role !== "") {
    return role;
  }

  const view = element.ownerDocument.defaultView;
  if (view !== null && element instanceof view.HTMLInputElement) {
    return element.type;
  }

  return element.localName;
};

const createVisibilityCheck = (host: Window) => {
  const styles = new WeakMap<Element, CSSStyleDeclaration>();
  const collapsed = new WeakMap<Element, boolean>();

  const getStyle = (element: Element) => {
    let style = styles.get(element);
    if (style === undefined) {
      style = host.getComputedStyle(element);
      styles.set(element, style);
    }
    return style;
  };

  const isCollapsed = (element: Element): boolean => {
    let result = collapsed.get(element);
    if (result === undefined) {
      const parent = element.parentElement;
      result = getStyle(element).display === "none" || (parent !== null && isCollapsed(parent));
      collapsed.set(element, result);
    }
    return result;
  };

  return (control: Element) => {
    // A file input usually hides behind a styled button; it stays reachable while its parent shows.
    const element = control.matches("input[type=file]")
      ? (control.parentElement ?? control)
      : control;
    return (
      element.closest(hiddenSelector) !== null ||
      getStyle(element).visibility !== "visible" ||
      isCollapsed(element)
    );
  };
};

const getPublicText = (isHidden: (element: Element) => boolean, element: Element): string => {
  if (isHidden(element) || element.closest(`${privateSelector},${editableSelector}`) !== null) {
    return "";
  }
  const view = element.ownerDocument.defaultView;
  return [...element.childNodes]
    .map(node =>
      view !== null && node instanceof view.Element
        ? getPublicText(isHidden, node)
        : node.nodeType === Node.TEXT_NODE
          ? node.textContent
          : ""
    )
    .join("");
};

const getElementLabelText = (isHidden: (element: Element) => boolean, element: Element): string => {
  const view = element.ownerDocument.defaultView;
  const labels: unknown = Reflect.get(element, "labels");
  if (view === null || !(labels instanceof view.NodeList)) {
    return "";
  }
  return [...labels]
    .filter(label => label instanceof view.HTMLLabelElement)
    .map(label => getPublicText(isHidden, label).trim())
    .join(" ");
};

const getLabel = (isHidden: (element: Element) => boolean, element: Element): string => {
  const controlLabel = element.getAttribute("data-maroni-control");
  if ((controlLabel !== null && controlLabel !== "") || element.closest(privateSelector) !== null) {
    return controlLabel ?? "";
  }

  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy !== null && labelledBy !== "") {
    const label = labelledBy
      .split(/\s+/)
      .map(id => element.ownerDocument.getElementById(id))
      .map(reference => (reference === null ? "" : getPublicText(isHidden, reference).trim()))
      .filter(Boolean)
      .join(" ");
    if (label !== "") {
      return label;
    }
  }

  const explicitLabel = element.getAttribute("aria-label");
  if (explicitLabel !== null && explicitLabel !== "") {
    return explicitLabel;
  }

  const label = getElementLabelText(isHidden, element);
  if (label !== "") {
    return label;
  }

  const role = element.getAttribute("role");
  const hasTextLabel =
    element.matches("a,button,summary,[data-maroni-control]") ||
    (role !== null && ["button", "link", "menuitem", "option", "tab"].includes(role));
  return (
    element.getAttribute("title") ??
    element.getAttribute("placeholder") ??
    element.getAttribute("name") ??
    (hasTextLabel ? getPublicText(isHidden, element).trim() : "")
  );
};

const isElementEnabled = (element: Element): boolean =>
  element.closest(':disabled,[aria-disabled="true"],[inert]') === null;

const getControlState = (
  element: Element
): Pick<MaroniControl, "checked" | "selected" | "expanded"> => {
  const state: Pick<MaroniControl, "checked" | "selected" | "expanded"> = {};
  if (element.closest(privateSelector) !== null) {
    return state;
  }

  const view = element.ownerDocument.defaultView;
  const ariaChecked = element.getAttribute("aria-checked");
  if (ariaChecked === "true" || ariaChecked === "false") {
    state.checked = ariaChecked === "true";
  } else if (
    view !== null &&
    element instanceof view.HTMLInputElement &&
    (element.type === "checkbox" || element.type === "radio")
  ) {
    state.checked = element.checked;
  }

  const ariaSelected = element.getAttribute("aria-selected");
  if (ariaSelected === "true" || ariaSelected === "false") {
    state.selected = ariaSelected === "true";
  }

  const ariaExpanded = element.getAttribute("aria-expanded");
  if (ariaExpanded === "true" || ariaExpanded === "false") {
    state.expanded = ariaExpanded === "true";
  }

  return state;
};

const setNativeInputValue = (
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) => {
  const proto = Reflect.getPrototypeOf(element);
  const descriptor = proto === null ? undefined : Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set !== undefined) {
    descriptor.set.call(element, value);
  } else {
    element.value = value;
  }
};

/**
 * Puts `window.maroniApi` on the page. `binding` connects the app's commands and state right
 * away; without it (the embed, or before the app has mounted) the command methods answer
 * with no commands and an empty state until `attachMaroniCommandBus` is called.
 */
export const installMaroniUi = (host: Window, binding?: MaroniCommandBusBinding): void => {
  if (binding !== undefined) {
    attachMaroniCommandBus(host, binding);
  }
  if (Object.prototype.hasOwnProperty.call(host, "maroniApi")) {
    return;
  }
  const { document } = host;
  const view = document.defaultView;
  if (view === null) {
    return;
  }
  const ids = new WeakMap<Element, string>();
  const nonce = Array.from(host.crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  const prefix = `control-${nonce}-`;
  let nextId = 0;

  const resolveElement = (id: string): Element | null => {
    if (
      typeof id !== "string" ||
      !id.startsWith(prefix) ||
      !/^[1-9]\d*$/.test(id.slice(prefix.length))
    ) {
      return null;
    }
    const selector = `[${controlAttribute}="${id}"]`;
    const element = document.querySelector(selector);
    return element?.matches(controlSelector) &&
      ids.get(element) === id &&
      !createVisibilityCheck(host)(element)
      ? element
      : null;
  };

  const list = (): MaroniControl[] => {
    const isHidden = createVisibilityCheck(host);
    return [...document.querySelectorAll(controlSelector)]
      .filter(element => !isHidden(element))
      .map(element => {
        let id = ids.get(element);
        if (id === undefined) {
          id = `${prefix}${++nextId}`;
          ids.set(element, id);
          element.setAttribute(controlAttribute, id);
        }

        return {
          id,
          label: getLabel(isHidden, element),
          role: getRole(element),
          visible: element.getClientRects().length !== 0,
          enabled: isElementEnabled(element),
          ...getControlState(element),
        };
      });
  };

  const target = (id: string): string | null =>
    resolveElement(id) ? `[${controlAttribute}="${id}"]` : null;

  const invoke = (id: string): boolean => {
    const element = resolveElement(id);
    if (!element || !isElementEnabled(element)) {
      return false;
    }
    if (element instanceof view.HTMLFormElement) {
      if (typeof element.requestSubmit === "function") {
        element.requestSubmit();
      } else {
        element.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true }));
      }
      return true;
    }
    if (element instanceof view.HTMLElement) {
      element.focus();
      element.click();
      return true;
    }
    element.dispatchEvent(new view.MouseEvent("click", { bubbles: true, cancelable: true }));
    return true;
  };

  const setValue = (id: string, value: string): boolean => {
    const element = resolveElement(id);
    if (!element || !isElementEnabled(element)) {
      return false;
    }
    if (
      element instanceof view.HTMLInputElement ||
      element instanceof view.HTMLTextAreaElement ||
      element instanceof view.HTMLSelectElement
    ) {
      element.focus();
      setNativeInputValue(element, value);
      element.dispatchEvent(new view.Event("input", { bubbles: true }));
      element.dispatchEvent(new view.Event("change", { bubbles: true }));
      return true;
    }
    if (
      element instanceof view.HTMLElement &&
      element.matches('[contenteditable]:not([contenteditable="false"])')
    ) {
      element.focus();
      element.textContent = value;
      element.dispatchEvent(new view.Event("input", { bubbles: true }));
      return true;
    }
    return false;
  };

  const pressKey = (id: string, key: string): boolean => {
    const element = resolveElement(id);
    if (!element || !isElementEnabled(element)) {
      return false;
    }
    if (element instanceof view.HTMLElement) {
      element.focus();
    }
    const init: KeyboardEventInit = { key, bubbles: true, cancelable: true };
    const keyDownAllowed = element.dispatchEvent(new view.KeyboardEvent("keydown", init));
    element.dispatchEvent(new view.KeyboardEvent("keypress", init));
    element.dispatchEvent(new view.KeyboardEvent("keyup", init));
    if (keyDownAllowed) {
      if (key === "Enter" && element instanceof view.HTMLInputElement && element.form !== null) {
        if (typeof element.form.requestSubmit === "function") {
          element.form.requestSubmit();
        }
      } else if ((key === "Enter" || key === " ") && element instanceof view.HTMLButtonElement) {
        element.click();
      } else if (key === "Enter" && element instanceof view.HTMLAnchorElement) {
        element.click();
      }
    }
    return true;
  };

  const press = (id?: string): boolean => {
    const element = id === undefined ? document.body : resolveElement(id);
    if (!element || !isElementEnabled(element)) {
      return false;
    }
    const mouse = { bubbles: true, cancelable: true, composed: true, detail: 1 };
    const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true };
    // As in a browser, cancelling pointerdown drops the mouse events that would follow it.
    const hasMouseEvents = element.dispatchEvent(
      new view.PointerEvent("pointerdown", { ...pointer, buttons: 1 })
    );
    if (
      hasMouseEvents &&
      element.dispatchEvent(new view.MouseEvent("mousedown", { ...mouse, buttons: 1 }))
    ) {
      // A press focuses what it lands on; on the empty page nothing keeps focus.
      const focused = id === undefined ? document.activeElement : element;
      if (focused instanceof view.HTMLElement) {
        focused[id === undefined ? "blur" : "focus"]();
      }
    }
    element.dispatchEvent(new view.PointerEvent("pointerup", pointer));
    if (hasMouseEvents) {
      element.dispatchEvent(new view.MouseEvent("mouseup", mouse));
    }
    if (element instanceof view.HTMLElement) {
      element.click();
    } else {
      element.dispatchEvent(new view.MouseEvent("click", mouse));
    }
    return true;
  };

  const hover = (id: string, hovered = true): boolean => {
    const element = resolveElement(id);
    if (!element) {
      return false;
    }
    // Enter and leave events do not bubble: every ancestor the pointer crosses gets its own.
    const crossed: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      crossed[hovered ? "unshift" : "push"](node);
    }
    const init = { bubbles: true, cancelable: true, composed: true };
    for (const [HoverEvent, kind] of [
      [view.PointerEvent, "pointer"],
      [view.MouseEvent, "mouse"],
    ] as const) {
      element.dispatchEvent(new HoverEvent(kind + (hovered ? "over" : "out"), init));
      for (const node of crossed) {
        node.dispatchEvent(new HoverEvent(kind + (hovered ? "enter" : "leave")));
      }
      // The pointer keeps moving: over the control, or over the page once it has left.
      (hovered ? element : document.documentElement).dispatchEvent(
        new HoverEvent(`${kind}move`, init)
      );
    }
    return true;
  };

  const pressGlobalKey = (key: string, modifiers?: MaroniKeyModifiers): boolean => {
    const element = document.activeElement ?? document.documentElement;
    // The page can pass anything here: only a modifier that is exactly true is held down.
    const given: unknown = modifiers;
    const isHeld = (name: keyof MaroniKeyModifiers) =>
      typeof given === "object" && given !== null && Reflect.get(given, name) === true;
    const init: KeyboardEventInit = {
      key,
      bubbles: true,
      cancelable: true,
      ctrlKey: isHeld("ctrlKey"),
      metaKey: isHeld("metaKey"),
      shiftKey: isHeld("shiftKey"),
      altKey: isHeld("altKey"),
    };
    for (const type of ["keydown", "keypress", "keyup"]) {
      element.dispatchEvent(new view.KeyboardEvent(type, init));
    }
    return true;
  };

  const setFiles = (id: string, files: MaroniFile[]): boolean => {
    const element = resolveElement(id);
    if (
      !(element instanceof view.HTMLInputElement) ||
      element.type !== "file" ||
      !isElementEnabled(element) ||
      !Array.isArray(files) ||
      (files.length > 1 && !element.multiple)
    ) {
      return false;
    }
    const transfer = new view.DataTransfer();
    for (const { name, content, type = "" } of files) {
      transfer.items.add(new view.File([content], name, { type }));
    }
    element.focus();
    element.files = transfer.files;
    element.dispatchEvent(new view.Event("input", { bubbles: true }));
    element.dispatchEvent(new view.Event("change", { bubbles: true }));
    return true;
  };

  const scroll = (id: string | null, top?: number): boolean => {
    if (id === null) {
      host.scrollTo(0, top ?? 0);
      document.dispatchEvent(new view.Event("scroll", { bubbles: true }));
      return true;
    }
    const element = resolveElement(id);
    if (!element) {
      return false;
    }
    if (top === undefined) {
      element.scrollIntoView({ block: "center" });
    } else {
      element.scrollTop = top;
      element.dispatchEvent(new view.Event("scroll"));
    }
    return true;
  };

  const slot = commandBusSlot(host);

  const commands: MaroniApi["commands"] = () =>
    (slot.binding?.registry.list() ?? []).map(({ id, description, sensitivity }) =>
      Object.freeze({ id, description, sensitivity })
    );

  // Any script in the page can call this with anything, so the arguments are typed as unknown,
  // and the returned promise always resolves to a result.
  const dispatch = async <TOutput = unknown>(
    id: unknown,
    input?: unknown
  ): Promise<CommandResult<TOutput>> => {
    if (typeof id !== "string") {
      return commandFailure("UNKNOWN_COMMAND", "There is no such command.");
    }
    const attached = slot.binding;
    if (attached === undefined) {
      return commandFailure("UNKNOWN_COMMAND", `There is no command "${id}".`);
    }
    // The registry gets a copy made now. The page cannot change the input while the user is
    // asked to confirm it, and no getter or Proxy of the page's runs inside the app.
    let request: unknown;
    try {
      request = host.structuredClone(input);
    } catch {
      return commandFailure("INVALID_INPUT", "The input must be plain data that can be copied.");
    }
    let result: CommandResult<TOutput>;
    try {
      result = await attached.registry.dispatchExternal<TOutput>(id, request);
    } catch {
      return commandFailure("EXECUTION_FAILED", "The command failed.");
    }
    // The page gets a copy, never a reference into the app's objects.
    try {
      return host.structuredClone(result);
    } catch {
      return commandFailure("EXECUTION_FAILED", "The command's result cannot be copied.");
    }
  };

  const state: MaroniApi["state"] = () =>
    projectSnapshot(slot.binding?.getSnapshot() ?? UNBOUND_SNAPSHOT);

  const subscribe = (listener: unknown): (() => void) => {
    if (!isListener(listener)) {
      return stopNothing;
    }
    slot.listeners.add(listener);
    return () => {
      slot.listeners.delete(listener);
    };
  };

  Object.defineProperty(host, "maroniApi", {
    value: Object.freeze({
      list,
      target,
      invoke,
      setValue,
      pressKey,
      press,
      hover,
      pressGlobalKey,
      setFiles,
      scroll,
      commands,
      dispatch,
      state,
      subscribe,
    } satisfies MaroniApi),
  });
};
