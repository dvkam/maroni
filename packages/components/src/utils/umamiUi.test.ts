import { beforeEach, describe, expect, it, vi } from "vitest";

import { type UmamiUi, installUmamiUi } from "./umamiUi";

declare global {
  interface Window {
    umamiApi?: UmamiUi;
  }
}

describe("umamiUi", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    if (!window.umamiApi) {
      installUmamiUi(window);
    }
  });

  it("lists controls with state and drives invoke, setValue, and pressKey", () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    const onKeyDown = vi.fn();
    const onClick = vi.fn();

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
    const switchBtn = document.querySelector('[role="switch"]') as HTMLButtonElement;
    switchBtn.addEventListener("click", onClick);
    const tablist = document.querySelector('[role="tablist"]')!;
    tablist.addEventListener("keydown", onKeyDown);

    const api = window.umamiApi!;
    const controls = api.list();

    const inputCtrl = controls.find(c => c.label === "Password");
    const switchCtrl = controls.find(c => c.label === "Dark mode");
    const tabCtrl = controls.find(c => c.label === "Tokens");
    const tablistCtrl = controls.find(c => c.role === "tablist");

    expect(inputCtrl).toBeDefined();
    expect(switchCtrl?.checked).toBe(false);
    expect(tabCtrl?.selected).toBe(true);
    expect(tablistCtrl).toBeDefined();

    expect(api.setValue(inputCtrl!.id, "secret123")).toBe(true);
    expect(api.list().find(c => c.id === inputCtrl!.id)?.value).toBe("secret123");

    expect(api.invoke(switchCtrl!.id)).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(1);

    expect(api.pressKey(tablistCtrl!.id, "ArrowRight")).toBe(true);
    expect(onKeyDown).toHaveBeenCalledTimes(1);

    const formCtrl = controls.find(c => c.role === "form");
    expect(api.invoke(formCtrl!.id)).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
