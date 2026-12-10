import { type Locator, type Page } from "@playwright/test";

import { type MaroniUi } from "../../../packages/components/src/utils/maroniUi";

declare global {
  interface Window {
    readonly maroniApi: MaroniUi;
  }
}

export class MaroniUiDriver {
  constructor(private readonly page: Page) {}

  async list() {
    return this.page.evaluate(() => window.maroniApi.list());
  }

  private async target(id: string) {
    const selector = await this.page.evaluate(control => window.maroniApi.target(control), id);
    if (selector === null) {
      throw new Error(`Unknown or stale Maroni control: ${id}`);
    }
    return this.page.locator(selector);
  }

  async click(id: string, options?: Parameters<Locator["click"]>[0]) {
    await (await this.target(id)).click(options);
  }

  async fill(id: string, value: string) {
    await (await this.target(id)).fill(value);
  }

  async setChecked(id: string, checked: boolean) {
    const target = await this.target(id);
    if ((await target.isChecked()) !== checked) {
      await target.press("Space");
      if ((await target.isChecked()) !== checked) {
        throw new Error(`Could not change checked state for Maroni control: ${id}`);
      }
    }
  }

  async select(id: string, values: string | string[]) {
    return (await this.target(id)).selectOption(values);
  }

  async upload(id: string, files: Parameters<Locator["setInputFiles"]>[0]) {
    await (await this.target(id)).setInputFiles(files);
  }

  async hover(id: string) {
    await (await this.target(id)).hover();
  }

  async press(key: string, id?: string) {
    if (id === undefined) {
      await this.page.keyboard.press(key);
    } else {
      await (await this.target(id)).press(key);
    }
  }

  /** Presses on the empty page, outside every control: dismisses popovers, menus and overlays. */
  async pressOutside() {
    return this.page.evaluate(() => window.maroniApi.press());
  }

  /** Scrolls a control into view, or to `top` pixels inside it; a null id scrolls the page. */
  async scroll(id: string | null, top?: number) {
    return this.page.evaluate(([control, to]) => window.maroniApi.scroll(control, to), [
      id,
      top,
    ] as const);
  }

  get pointer() {
    return this.page.mouse;
  }

  get keyboard() {
    return this.page.keyboard;
  }

  get touch() {
    return this.page.touchscreen;
  }
}
