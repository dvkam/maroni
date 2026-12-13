import { createRequire } from "node:module";

const hasFunction = <TName extends string>(
  value: unknown,
  name: TName
): value is Record<TName, (...args: unknown[]) => unknown> =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, name) === "function";

/**
 * Fires `type` at `target` as the browser itself does for a person's pointer, key press or
 * assistive technology: `event.isTrusted` is true. jsdom, like a browser, marks every event a
 * script creates as untrusted, user-event's included; its own helper for the events it fires
 * stands in for the person here. Works for elements of any jsdom window. Returns false when a
 * listener prevented the event.
 *
 * A subpath of its own, because it loads Node's `module`, which the root entry must not.
 */
export const dispatchTrustedEvent = (
  target: Element,
  type: string,
  init: EventInit = { bubbles: true, cancelable: true }
): boolean => {
  const load = createRequire(import.meta.url);
  const events: unknown = load("jsdom/lib/jsdom/living/helpers/events.js");
  const utils: unknown = load("jsdom/lib/jsdom/living/generated/utils.js");
  if (!hasFunction(events, "fireAnEvent") || !hasFunction(utils, "implForWrapper")) {
    throw new Error("jsdom no longer has the helpers this test fires a trusted event with.");
  }
  return events.fireAnEvent(type, utils.implForWrapper(target), undefined, init) === true;
};
