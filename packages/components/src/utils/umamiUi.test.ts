import { type UmamiUi, installUmamiUi } from "./umamiUi";

const isUmamiUi = (value: unknown): value is UmamiUi =>
  typeof value === "object" &&
  value !== null &&
  "list" in value &&
  typeof value.list === "function" &&
  "target" in value &&
  typeof value.target === "function";

const getUmamiApi = (host: Window): UmamiUi => {
  const api: unknown = Reflect.get(host, "umamiApi");
  if (!isUmamiUi(api)) {
    throw new Error("umamiApi not installed");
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
  installUmamiUi(host);
  const ui = getUmamiApi(host);
  return { frame, ui, id: ui.list()[0]!.id };
};

test("catalogs native, ARIA, and custom controls without returning input values", () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const host = frame.contentWindow!;
  host.document.body.innerHTML = `
    <label for="password">Wallet password</label>
    <input id="password" type="password" value="not catalog metadata">
    <input type="hidden" value="not a control">
    <button type="button" disabled>Continue</button>
    <div aria-label="Actions" tabindex="-1"></div>
    <span id="label">Choose network</span>
    <div role="option" aria-labelledby="label" aria-disabled="true"></div>
    <svg data-umami-control="Copy"></svg>
  `;
  const button = host.document.querySelector("button")!;

  installUmamiUi(host);
  const ui = getUmamiApi(host);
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
  installUmamiUi(host);
  expect(getUmamiApi(host)).toBe(ui);
  const id = controls[1]!.id;
  expect(host.document.querySelector(ui.target(id)!)).toBe(button);
  button.remove();
  expect(ui.target(id)).toBeNull();
  frame.remove();
});

test("cannot resolve a cached control ID in another document", () => {
  const previous = makeCatalog("Lock Umami");
  previous.frame.remove();
  const current = makeCatalog("Unlock");
  expect(current.id).not.toBe(previous.id);
  expect(current.ui.target(previous.id)).toBeNull();
  expect(current.ui.target(current.id)).not.toBeNull();
  current.frame.remove();
});
