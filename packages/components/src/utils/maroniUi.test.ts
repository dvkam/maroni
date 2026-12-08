import { beforeEach, describe, expect, it, vi } from "vitest";

import { type MaroniUi, installMaroniUi } from "./maroniUi";

declare global {
  interface Window {
    maroniApi?: MaroniUi;
  }
}

describe("maroniUi", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    if (!window.maroniApi) {
      installMaroniUi(window);
    }
  });

  it("lists controls with state and drives invoke, setValue, and pressKey", () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    const onKeyDown = vi.fn<() => void>();
    const onClick = vi.fn<() => void>();

    document.body.innerHTML = `
      <form aria-label="Unlock wallet">
        <input aria-label="Password" type="password" />
        <button type="submit">Unlock</button>
      </form>
      <button role="switch" aria-label="Dark mode" aria-checked="false"></button>
      <div role="tablist" aria-label="Navigation">
        <button role="tab" aria-selected="true">Tokens</button>
      </div>
    `;

    const form = document.querySelector("form")!;
    form.addEventListener("submit", onSubmit);
    const switchBtn = document.querySelector('[role="switch"]')!;
    switchBtn.addEventListener("click", onClick);
    const tablist = document.querySelector('[role="tablist"]')!;
    tablist.addEventListener("keydown", onKeyDown);

    const api = window.maroniApi!;
    const controls = api.list();

    const inputCtrl = controls.find(c => c.label === "Password");
    const switchCtrl = controls.find(c => c.label === "Dark mode");
    const tabCtrl = controls.find(c => c.label === "Tokens");
    const tablistCtrl = controls.find(c => c.role === "tablist");

    expect(inputCtrl).toBeDefined();
    expect(switchCtrl?.checked).toBe(false);
    expect(tabCtrl?.selected).toBe(true);
    expect(tablistCtrl).toBeDefined();

    expect(api.setValue(inputCtrl!.id, "test-password")).toBe(true);
    expect(document.querySelector("input")).toHaveValue("test-password");
    expect(api.list().find(c => c.id === inputCtrl!.id)).not.toHaveProperty("value");
    expect(api.pressKey(inputCtrl!.id, "Enter")).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    expect(api.invoke(switchCtrl!.id)).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(1);

    expect(api.pressKey(tablistCtrl!.id, "ArrowRight")).toBe(true);
    expect(onKeyDown).toHaveBeenCalledTimes(1);

    const formCtrl = controls.find(c => c.role === "form");
    expect(api.invoke(formCtrl!.id)).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(api.target(inputCtrl!.id)).toBeTruthy();
    expect(api.target("missing-id")).toBeNull();
    expect(api.invoke("missing-id")).toBe(false);
    expect(api.setValue("missing-id", "x")).toBe(false);
    expect(api.pressKey("missing-id", "Enter")).toBe(false);
  });

  it("handles pressKey activation, contenteditable, select, checkbox, expanded, and disabled controls", () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    const onBtnClick = vi.fn<() => void>();
    const onLinkClick = vi.fn((e: Event) => e.preventDefault());

    document.body.innerHTML = `
      <form aria-label="Test form">
        <input aria-label="Text field" type="text" value="abc" />
        <button type="submit">Submit form</button>
      </form>
      <a href="#next">Next page</a>
      <textarea aria-label="Notes">hello</textarea>
      <select aria-label="Network">
        <option value="mainnet">Mainnet</option>
        <option value="ghostnet">Ghostnet</option>
      </select>
      <input aria-label="Remember me" type="checkbox" checked />
      <button aria-expanded="true">Accordion</button>
      <div role="textbox" aria-label="Rich editor" contenteditable="true">initial</div>
      <button disabled>Disabled action</button>
      <input aria-label="Disabled input" type="text" disabled />
    `;

    const form = document.querySelector("form")!;
    form.addEventListener("submit", onSubmit);
    const submitBtn = document.querySelector('button[type="submit"]')!;
    submitBtn.addEventListener("click", onBtnClick);
    const link = document.querySelector("a")!;
    link.addEventListener("click", onLinkClick);

    const api = window.maroniApi!;
    const controls = api.list();

    const textCtrl = controls.find(c => c.label === "Text field")!;
    const submitCtrl = controls.find(c => c.label === "Submit form")!;
    const linkCtrl = controls.find(c => c.label === "Next page")!;
    const notesCtrl = controls.find(c => c.label === "Notes")!;
    const selectCtrl = controls.find(c => c.label === "Network")!;
    const checkCtrl = controls.find(c => c.label === "Remember me")!;
    const accCtrl = controls.find(c => c.label === "Accordion")!;
    const richCtrl = controls.find(c => c.label === "Rich editor")!;
    const disabledBtnCtrl = controls.find(c => c.label === "Disabled action")!;
    const disabledInputCtrl = controls.find(c => c.label === "Disabled input")!;

    expect(checkCtrl.checked).toBe(true);
    expect(accCtrl.expanded).toBe(true);
    expect(richCtrl).not.toHaveProperty("value");
    expect(notesCtrl).not.toHaveProperty("value");
    expect(selectCtrl).not.toHaveProperty("value");
    expect(disabledBtnCtrl.enabled).toBe(false);

    expect(api.pressKey(textCtrl.id, "Enter")).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    expect(api.pressKey(submitCtrl.id, "Enter")).toBe(true);
    expect(api.pressKey(submitCtrl.id, " ")).toBe(true);
    expect(onBtnClick).toHaveBeenCalledTimes(2);

    expect(api.pressKey(linkCtrl.id, "Enter")).toBe(true);
    expect(onLinkClick).toHaveBeenCalledTimes(1);

    expect(api.setValue(notesCtrl.id, "updated")).toBe(true);
    expect(api.setValue(selectCtrl.id, "ghostnet")).toBe(true);
    expect(api.setValue(richCtrl.id, "edited")).toBe(true);
    expect(api.setValue(accCtrl.id, "noop")).toBe(false);

    expect(api.invoke(disabledBtnCtrl.id)).toBe(false);
    expect(api.setValue(disabledInputCtrl.id, "nope")).toBe(false);
    expect(api.pressKey(disabledBtnCtrl.id, "Enter")).toBe(false);
  });

  it("lists visible public labels and keeps editable and private text out of control names", () => {
    document.body.innerHTML = `
      <button aria-labelledby="public-label hidden-label editable-label private-label"></button>
      <span id="public-label">Continue</span>
      <span id="hidden-label" hidden>Hidden label</span>
      <span id="editable-label" contenteditable>Editable label</span>
      <span id="private-label" data-maroni-private>Private label</span>
      <button>Cancel <span style="display: none">Hidden text</span></button>
      <div hidden><button>Hidden action</button></div>
      <input type="hidden" tabindex="0" aria-label="Hidden field" />
      <input type="text" data-maroni-private data-maroni-control="Password" value="test-password" />
    `;

    const api = window.maroniApi!;
    const controls = api.list();

    expect(controls.map(control => control.label).filter(Boolean)).toEqual([
      "Continue",
      "Cancel",
      "Password",
    ]);
    expect(controls.find(control => control.label === "Password")).not.toHaveProperty("value");

    const cancel = controls.find(control => control.label === "Cancel")!;
    document.querySelectorAll("button")[1]!.hidden = true;
    expect(api.target(cancel.id)).toBeNull();
    expect(api.invoke(cancel.id)).toBe(false);
  });
});

const isMaroniUi = (value: unknown): value is MaroniUi =>
  typeof value === "object" &&
  value !== null &&
  "list" in value &&
  typeof value.list === "function" &&
  "target" in value &&
  typeof value.target === "function";

const getMaroniApi = (host: Window): MaroniUi => {
  const api: unknown = Reflect.get(host, "maroniApi");
  if (!isMaroniUi(api)) {
    throw new Error("maroniApi not installed");
  }
  return api;
};

const makeCatalog = (label: string) => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const host = frame.contentWindow!;
  const button = host.document.createElement("button");
  button.textContent = label;
  host.document.body.append(button);
  installMaroniUi(host);
  const ui = getMaroniApi(host);
  return { frame, ui, id: ui.list()[0]!.id };
};

it("catalogs native, ARIA, and custom controls without returning input values", () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const host = frame.contentWindow!;
  host.document.body.innerHTML = `
    <label for="password">Wallet password</label>
    <input id="password" type="password" value="not catalog metadata">
    <input type="hidden" value="not a control">
    <button type="button" disabled><span>Continue</span></button>
    <div aria-label="Actions" tabindex="-1"></div>
    <span id="label">Choose network</span>
    <div role="option" aria-labelledby="label" aria-disabled="true"></div>
    <svg data-maroni-control="Copy"></svg>
  `;
  const button = host.document.querySelector("button")!;

  installMaroniUi(host);
  const ui = getMaroniApi(host);
  const controls = ui.list();
  expect(controls.map(item => [item.role, item.label, item.enabled])).toEqual([
    ["password", "Wallet password", true],
    ["button", "Continue", false],
    ["div", "Actions", true],
    ["option", "Choose network", false],
    ["svg", "Copy", true],
  ]);
  expect(JSON.stringify(controls)).not.toContain("not catalog metadata");
  expect(ui.list()).toEqual(controls);
  expect(ui.target('"] *')).toBeNull();
  expect(Reflect.apply(ui.target, ui, [undefined])).toBeNull();
  installMaroniUi(host);
  expect(getMaroniApi(host)).toBe(ui);
  const id = controls[1]!.id;
  expect(host.document.querySelector(ui.target(id)!)).toBe(button);
  button.remove();
  expect(ui.target(id)).toBeNull();
  frame.remove();
});

it("exposes window.maroniApi as a frozen read-only property", () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const host = frame.contentWindow!;

  installMaroniUi(host);
  const maroniApi = getMaroniApi(host);
  expect(Object.isFrozen(maroniApi)).toBe(true);
  expect(Object.getOwnPropertyDescriptor(host, "maroniApi")).toMatchObject({
    writable: false,
    configurable: false,
  });
  expect(Object.prototype.hasOwnProperty.call(host, "umamiApi")).toBe(false);
  frame.remove();
});

it("cannot resolve a cached control ID in another document", () => {
  const previous = makeCatalog("Lock Maroni");
  previous.frame.remove();
  const current = makeCatalog("Unlock");
  expect(current.id).not.toBe(previous.id);
  expect(current.ui.target(previous.id)).toBeNull();
  expect(current.ui.target(current.id)).not.toBeNull();
  current.frame.remove();
});
