const controlAttribute = "data-umami-control-id";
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
};

export type UmamiUi = {
  list(): UmamiControl[];
  target(id: string): string | null;
};

const getRole = (element: Element): string => {
  const role = element.getAttribute("role");
  if (role !== null && role !== "") {
    return role;
  }

  if (element.localName === "input") {
    const inputType = element.getAttribute("type");
    return inputType !== null && inputType !== "" ? inputType : "text";
  }

  return element.localName;
};

const getElementLabelTexts = (element: Element): string[] => {
  const labels: unknown = Reflect.get(element, "labels");
  if (labels === null || typeof labels !== "object") {
    return [];
  }
  const length: unknown = Reflect.get(labels, "length");
  if (typeof length !== "number") {
    return [];
  }
  const texts: string[] = [];
  for (let i = 0; i < length; i++) {
    const item: unknown = Reflect.get(labels, i);
    if (typeof item === "object" && item !== null) {
      const text: unknown = Reflect.get(item, "textContent");
      if (typeof text === "string") {
        texts.push(text.trim());
      }
    }
  }
  return texts;
};

const getLabel = (element: Element): string => {
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy !== null && labelledBy !== "") {
    const label = labelledBy
      .split(/\s+/)
      .map(id => (element.ownerDocument.getElementById(id)?.textContent ?? "").trim())
      .filter(Boolean)
      .join(" ");
    if (label !== "") {
      return label;
    }
  }

  const explicitLabel =
    element.getAttribute("data-umami-control") ?? element.getAttribute("aria-label");
  if (explicitLabel !== null && explicitLabel !== "") {
    return explicitLabel;
  }

  const label = getElementLabelTexts(element).join(" ");
  if (label !== "") {
    return label;
  }

  const role = element.getAttribute("role");
  const hasTextLabel =
    element.matches("a,button,summary,[data-umami-control]") ||
    (role !== null && ["button", "link", "menuitem", "option", "tab"].includes(role));
  return (
    element.getAttribute("title") ??
    element.getAttribute("placeholder") ??
    element.getAttribute("name") ??
    (hasTextLabel && element.textContent ? element.textContent.trim() : "")
  );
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

  const list = (): UmamiControl[] =>
    [...document.querySelectorAll(controlSelector)].map(element => {
      let id = ids.get(element);
      if (id === undefined) {
        id = `${prefix}${++nextId}`;
        ids.set(element, id);
        element.setAttribute(controlAttribute, id);
      }

      return {
        id,
        label: getLabel(element),
        role: getRole(element),
        visible:
          !element.closest('[hidden],[aria-hidden="true"],[inert]') &&
          element.getClientRects().length !== 0 &&
          host.getComputedStyle(element).visibility === "visible",
        enabled: !element.closest(':disabled,[aria-disabled="true"],[inert]'),
      };
    });

  Object.defineProperty(host, "umamiApi", {
    value: Object.freeze({
      list,
      target: (id: string) => {
        if (
          typeof id !== "string" ||
          !id.startsWith(prefix) ||
          !/^[1-9]\d*$/.test(id.slice(prefix.length))
        ) {
          return null;
        }
        const selector = `[${controlAttribute}="${id}"]`;
        const element = document.querySelector(selector);
        return element?.matches(controlSelector) && ids.get(element) === id ? selector : null;
      },
    } satisfies UmamiUi),
  });
};
