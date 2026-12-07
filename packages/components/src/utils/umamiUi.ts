const controlAttribute = "data-umami-control-id";
const hiddenSelector = '[hidden],[aria-hidden="true"],[inert],input[type="hidden"]';
const privateSelector = "[data-umami-private]";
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
  "[data-umami-control]",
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

export type UmamiControl = {
  id: string;
  label: string;
  role: string;
  visible: boolean;
  enabled: boolean;
  checked?: boolean;
  selected?: boolean;
  expanded?: boolean;
};

export type UmamiUi = {
  list(): UmamiControl[];
  target(id: string): string | null;
  invoke(id: string): boolean;
  setValue(id: string, value: string): boolean;
  pressKey(id: string, key: string): boolean;
};

const getRole = (element: Element): string => {
  const role = element.getAttribute("role");
  if (role) {
    return role;
  }

  if (element.localName === "input") {
    return (element as HTMLInputElement).type;
  }

  return element.localName;
};

const createVisibilityCheck = (host: Window) => {
  const styles = new WeakMap<Element, CSSStyleDeclaration>();
  const collapsed = new WeakMap<Element, boolean>();

  const getStyle = (element: Element) => {
    let style = styles.get(element);
    if (!style) {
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
    Boolean(element.closest(hiddenSelector)) ||
    getStyle(element).visibility !== "visible" ||
    isCollapsed(element);
};

const getPublicText = (isHidden: (element: Element) => boolean, element: Element): string => {
  if (isHidden(element) || element.closest(`${privateSelector},${editableSelector}`)) {
    return "";
  }
  return [...element.childNodes]
    .map(node =>
      node instanceof Element
        ? getPublicText(isHidden, node)
        : node.nodeType === Node.TEXT_NODE
          ? node.textContent
          : ""
    )
    .join("");
};

const getLabel = (isHidden: (element: Element) => boolean, element: Element): string => {
  const controlLabel = element.getAttribute("data-umami-control");
  if (controlLabel || element.closest(privateSelector)) {
    return controlLabel ?? "";
  }

  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const label = labelledBy
      .split(/\s+/)
      .map(id => element.ownerDocument.getElementById(id))
      .map(reference => (reference ? getPublicText(isHidden, reference).trim() : ""))
      .filter(Boolean)
      .join(" ");
    if (label) {
      return label;
    }
  }

  const explicitLabel = element.getAttribute("aria-label");
  if (explicitLabel) {
    return explicitLabel;
  }

  if ("labels" in element) {
    const label = [...((element as HTMLInputElement).labels ?? [])]
      .map(item => getPublicText(isHidden, item).trim())
      .join(" ");
    if (label) {
      return label;
    }
  }

  const role = element.getAttribute("role");
  const hasTextLabel =
    element.matches("a,button,summary,[data-umami-control]") ||
    (role !== null && ["button", "link", "menuitem", "option", "tab"].includes(role));
  return (
    element.getAttribute("title") ||
    element.getAttribute("placeholder") ||
    element.getAttribute("name") ||
    (hasTextLabel ? getPublicText(isHidden, element).trim() : "")
  );
};

const isElementEnabled = (element: Element): boolean =>
  !element.closest(':disabled,[aria-disabled="true"],[inert]');

const getControlState = (
  element: Element
): Pick<UmamiControl, "checked" | "selected" | "expanded"> => {
  const state: Pick<UmamiControl, "checked" | "selected" | "expanded"> = {};
  if (element.closest(privateSelector)) {
    return state;
  }

  const ariaChecked = element.getAttribute("aria-checked");
  if (ariaChecked === "true" || ariaChecked === "false") {
    state.checked = ariaChecked === "true";
  } else if (
    element instanceof HTMLInputElement &&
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
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set) {
    descriptor.set.call(element, value);
  } else {
    element.value = value;
  }
};

export const installUmamiUi = (host: Window): void => {
  if (Object.prototype.hasOwnProperty.call(host, "umamiApi")) {
    return;
  }
  const { document } = host;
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

  const list = (): UmamiControl[] => {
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
    if (element instanceof HTMLFormElement) {
      if (typeof element.requestSubmit === "function") {
        element.requestSubmit();
      } else {
        element.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
      return true;
    }
    if (element instanceof HTMLElement) {
      element.focus();
      element.click();
      return true;
    }
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return true;
  };

  const setValue = (id: string, value: string): boolean => {
    const element = resolveElement(id);
    if (!element || !isElementEnabled(element)) {
      return false;
    }
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
    ) {
      element.focus();
      setNativeInputValue(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    if (
      element instanceof HTMLElement &&
      element.getAttribute("contenteditable") &&
      element.getAttribute("contenteditable") !== "false"
    ) {
      element.focus();
      element.textContent = value;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
    return false;
  };

  const pressKey = (id: string, key: string): boolean => {
    const element = resolveElement(id);
    if (!element || !isElementEnabled(element)) {
      return false;
    }
    if (element instanceof HTMLElement) {
      element.focus();
    }
    const init: KeyboardEventInit = { key, bubbles: true, cancelable: true };
    const keyDownAllowed = element.dispatchEvent(new KeyboardEvent("keydown", init));
    element.dispatchEvent(new KeyboardEvent("keypress", init));
    element.dispatchEvent(new KeyboardEvent("keyup", init));
    if (keyDownAllowed) {
      if (key === "Enter" && element instanceof HTMLInputElement && element.form) {
        if (typeof element.form.requestSubmit === "function") {
          element.form.requestSubmit();
        }
      } else if ((key === "Enter" || key === " ") && element instanceof HTMLButtonElement) {
        element.click();
      } else if (key === "Enter" && element instanceof HTMLAnchorElement) {
        element.click();
      }
    }
    return true;
  };

  Object.defineProperty(host, "umamiApi", {
    value: Object.freeze({
      list,
      target,
      invoke,
      setValue,
      pressKey,
    } satisfies UmamiUi),
  });
};
