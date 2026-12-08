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

export type MaroniUi = {
  list(): MaroniControl[];
  target(id: string): string | null;
  invoke(id: string): boolean;
  setValue(id: string, value: string): boolean;
  pressKey(id: string, key: string): boolean;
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

  return (element: Element) =>
    element.closest(hiddenSelector) !== null ||
    getStyle(element).visibility !== "visible" ||
    isCollapsed(element);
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

export const installMaroniUi = (host: Window): void => {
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

  Object.defineProperty(host, "maroniApi", {
    value: Object.freeze({
      list,
      target,
      invoke,
      setValue,
      pressKey,
    } satisfies MaroniUi),
  });
};
