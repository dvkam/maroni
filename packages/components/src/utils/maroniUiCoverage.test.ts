import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { parseSync } from "oxc-parser";

import { type MaroniUi, installMaroniUi } from "./maroniUi";

const root = resolve(__dirname, "../../../..");
/** Renderers that install `window.maroniApi`; their JSX is scanned. */
const sources = [
  "apps/desktop/src",
  "apps/embed-iframe/src",
  "apps/web/src",
  "packages/components/src",
];
/** Everything that runs in those renderers; scanned for listeners JSX does not show. */
const runtimeSources = [
  ...sources,
  ...readdirSync(join(root, "packages"))
    .filter(name => name !== "components" && name !== "test-utils")
    .map(name => `packages/${name}/src`)
    .filter(source => existsSync(join(root, source))),
];
const nativeControls = new Set(["button", "input", "select", "textarea", "form", "summary", "a"]);
const roleControls = new Set([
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
]);
const uiControls = new Set([
  "Accordion",
  "AccordionButton",
  "BaseCheckbox.Root",
  "BaseMenu.Item",
  "BaseMenu.Trigger",
  "BaseSwitch.Root",
  "Button",
  "Checkbox",
  "CloseButton",
  "IconButton",
  "Input",
  "MenuItem",
  "ModalCloseButton",
  "RadioGroup",
  "Switch",
  "Tabs",
  "Textarea",
]);
/** Components trusted to put the handlers they receive on a control; each is verified below. */
const composedControls = new Set([
  "AccountTile",
  "BaseBackButton",
  "BaseCloseButton",
  "ConfirmationModal",
  "CrossButton",
  "EmptyMessage",
  "EnterAndConfirmPassword",
  "EnterPassword",
  "IconButtonWithText",
  "LoginButton",
  "LoginButtonComponent",
  "MasterPasswordModal",
  "ModalBackButton",
  "ModalCloseButton",
  "NameAccountDisplay",
  "NameAccountModal",
  "NFTCard",
  "RoundButton",
  "Select",
  "SendButton",
  "SettingsCardWithDrawerIcon",
  "SignButton",
  "Suggestions",
  "Tag",
]);
/** The `maroniApi` method that reaches each kind of JSX handler. Other kinds fail the scan. */
const handlerMethods: [RegExp, keyof MaroniUi][] = [
  [/^on(Click|Submit|Reset)/, "invoke"],
  [/^on(Change|Input|BeforeInput)/, "setValue"],
  [/^onKey/, "pressKey"],
  [/^on(Focus|Blur)/, "invoke"],
  [/^on(Mouse|Pointer)(Down|Up)/, "press"],
  [/^on(Mouse|Pointer)(Enter|Leave|Over|Out|Move)/, "hover"],
  [/^onScroll/, "scroll"],
];
const userInputEvent =
  /^(key|mouse|pointer|touch|drag|composition)|^(click|dblclick|auxclick|contextmenu|wheel|scroll|scrollend|drop|input|beforeinput|change|focus|focusin|focusout|blur|copy|cut|paste|resize|select|selectionchange|submit|reset)$/;
/**
 * Interactions wired up outside JSX, as `<file> <event or observer>`. Each names the `maroniApi`
 * method that reaches it, or says why only the harness that owns the browser window can.
 */
const imperativeInteractions: Record<string, keyof MaroniUi | { harness: string }> = {
  "apps/desktop/src/views/home/AccountListWithDrawer.tsx keydown": "pressGlobalKey",
  "apps/desktop/src/views/nfts/NftsView.tsx keydown": "pressGlobalKey",
  "apps/web/src/components/AccountSelectorModal/AccountSelectorModal.tsx IntersectionObserver":
    "scroll",
  "apps/web/src/components/Header/Header.tsx IntersectionObserver": "scroll",
  // Once a tab's session has ended, every input is refused until the page leaves for the lock
  // screen. maroniApi's events reach the refusal as a person's do, and do nothing either.
  "apps/web/src/utils/sessionExpiry.ts click": "invoke",
  "apps/web/src/utils/sessionExpiry.ts input": "setValue",
  "apps/web/src/utils/sessionExpiry.ts keydown": "pressKey",
  "apps/web/src/utils/sessionExpiry.ts mousedown": "press",
  "apps/web/src/utils/sessionExpiry.ts pointerdown": "press",
  "apps/web/src/utils/sessionExpiry.ts submit": "invoke",
  // Unlock with passkey reacts only to a trusted click: the operating system's passkey prompt
  // opens only when the person asks for it. `invoke` reaches the button and is ignored on purpose.
  "apps/web/src/views/SessionLogin/SessionLogin.tsx click": {
    harness: "only the person's own click or key press starts a passkey prompt",
  },
  // Ctrl+K or Cmd+K, which opens the asset search; pressed with modifiers.
  "packages/components/src/assetSearch/trigger.tsx keydown": "pressGlobalKey",
  // Confirm reacts only to a trusted click, which no script can produce. `invoke` reaches the
  // button and is ignored on purpose: a command dispatched through maroniApi is confirmed by the
  // person alone.
  "packages/components/src/commands/CommandConfirmation.tsx click": {
    harness: "only the person's own click or key press confirms a command",
  },
  // A windowed list renders more rows as focus moves through it or the page scrolls.
  "packages/components/src/hooks/useVirtualWindow.ts focusin": "invoke",
  "packages/components/src/hooks/useVirtualWindow.ts resize": {
    harness: "the viewport size belongs to the browser window",
  },
  "packages/components/src/hooks/useVirtualWindow.ts scroll": "scroll",
  "packages/components/src/ui/Hooks.ts change": {
    harness: "media queries follow the viewport size and the OS theme",
  },
  "packages/components/src/ui/Hooks.ts mousedown": "press",
  // Same listener as mousedown; `press` reaches it through the mouse event.
  "packages/components/src/ui/Hooks.ts touchstart": "press",
  "packages/components/src/ui/breakpoints.ts change": {
    harness: "media queries follow the viewport size",
  },
  "packages/components/src/ui/breakpoints.ts resize": {
    harness: "the viewport size belongs to the browser window",
  },
  "packages/data-polling/src/useGetOperations.tsx IntersectionObserver": "scroll",
  // The idle lock of the web wallet. Only the person's own click, key press, text, tap or wheel
  // counts as use and keeps the wallet open. maroniApi's events are untrusted: they reach these
  // listeners, never count as use, and are refused once the session is over, as any input is.
  "packages/state/src/session/idleLock.ts click": {
    harness: "only the person's own click counts as use of the wallet",
  },
  "packages/state/src/session/idleLock.ts input": {
    harness: "only the person's own typing counts as use of the wallet",
  },
  "packages/state/src/session/idleLock.ts keydown": {
    harness: "only the person's own key press counts as use of the wallet",
  },
  "packages/state/src/session/idleLock.ts pointerdown": {
    harness: "only the person's own tap or click counts as use of the wallet",
  },
  "packages/state/src/session/idleLock.ts wheel": {
    harness: "only the person's own wheel counts as use; maroniApi.scroll sends no wheel event",
  },
  // Pointer movement and the window coming into focus only check whether the session is over.
  "packages/state/src/session/idleLock.ts pointermove": "hover",
  "packages/state/src/session/idleLock.ts focus": {
    harness: "the focus of the browser window belongs to the browser",
  },
};
/** Library elements that react to hover without a JSX handler; they must be cataloged. */
const hoverTriggers: Record<string, string> = {
  "packages/components/src/ui/Tooltip.tsx": "BaseTooltip.Trigger",
};

interface AstNode {
  type: string;
  start?: number;
  end?: number;
  [key: string]: unknown;
}

const isAstNode = (value: unknown): value is AstNode =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { type?: unknown }).type === "string";

const getLineNumber = (content: string, offset: number): number => {
  let line = 1;
  for (let i = 0; i < offset && i < content.length; i++) {
    if (content.charCodeAt(i) === 10) {
      line++;
    }
  }
  return line;
};

const sliceNode = (content: string, node: AstNode | null | undefined): string => {
  if (!node || typeof node.start !== "number" || typeof node.end !== "number") {
    return "";
  }
  return content.slice(node.start, node.end);
};

const walk = (directory: string, pattern: RegExp): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "mocks" ? [] : walk(path, pattern);
    }
    return pattern.test(entry.name) ? [path] : [];
  });

const forEachNode = (node: unknown, visit: (node: AstNode) => void) => {
  if (!isAstNode(node)) {
    return;
  }
  visit(node);
  for (const value of Object.values(node)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      forEachNode(item, visit);
    }
  }
};

const readElement = (content: string, opening: AstNode) => {
  const attributes = new Map<string, AstNode | null>();
  const rawAttributes = Array.isArray(opening["attributes"]) ? opening["attributes"] : [];
  for (const attr of rawAttributes) {
    if (isAstNode(attr) && attr.type === "JSXAttribute" && isAstNode(attr["name"])) {
      const name = sliceNode(content, attr["name"]);
      const val = isAstNode(attr["value"]) ? attr["value"] : null;
      attributes.set(name, val);
    }
  }
  const value = (name: string): string | undefined => {
    const initial = attributes.get(name);
    return initial?.type === "Literal" && typeof initial["value"] === "string"
      ? initial["value"]
      : undefined;
  };
  const tag = isAstNode(opening["name"]) ? sliceNode(content, opening["name"]) : "";
  const nativeTag = value("as") ?? tag;
  const hasNativeTarget =
    nativeControls.has(nativeTag) && (nativeTag !== "a" || attributes.has("href"));
  const isUiControl =
    (uiControls.has(tag) && !attributes.has("as")) ||
    (tag === "Link" && (attributes.has("href") || attributes.has("to"))) ||
    (tag === "ChakraTab" && attributes.has("to"));
  const role = value("role");
  const hasOwnTarget =
    hasNativeTarget ||
    isUiControl ||
    attributes.has("data-maroni-control") ||
    attributes.has("tabIndex") ||
    (role !== undefined && roleControls.has(role));
  return {
    attributes,
    tag,
    hasOwnTarget,
    hasTarget: hasOwnTarget || composedControls.has(tag),
    isFileInput: value("type") === "file",
  };
};

const scanRenderers = () => {
  const unlisted: string[] = [];
  const reached: [site: string, method: keyof MaroniUi][] = [];
  const definitions = new Map<string, { site: string; tags: Set<string>; hasControl: boolean }[]>();
  const usedComposed = new Set<string>();
  const handlersBySource: Record<string, number> = {};
  let handlers = 0;
  let fileInputs = 0;
  let tooltips = 0;

  for (const file of sources.flatMap(source =>
    walk(join(root, source), /(?<!\.test|\.stories)\.tsx$/)
  )) {
    const content = readFileSync(file, "utf8");
    const path = relative(root, file);
    const at = (node: AstNode) => `${path}:${getLineNumber(content, node.start ?? 0)}`;

    forEachNode(parseSync(file, content).program, node => {
      const defined = isAstNode(node["id"]) ? node["id"]["name"] : undefined;
      if (
        typeof defined === "string" &&
        composedControls.has(defined) &&
        (node.type === "VariableDeclarator" || node.type === "FunctionDeclaration")
      ) {
        const definition = { site: at(node), tags: new Set<string>(), hasControl: false };
        forEachNode(node["init"] ?? node["body"], child => {
          if (child.type === "JSXOpeningElement") {
            const { tag, hasOwnTarget } = readElement(content, child);
            definition.tags.add(tag);
            definition.hasControl ||= hasOwnTarget;
          }
        });
        // A definition without JSX only forwards to another one, as `lazy(() => import(...))` does.
        if (definition.tags.size > 0) {
          definitions.set(defined, [...(definitions.get(defined) ?? []), definition]);
        }
      }

      if (
        node.type === "JSXElement" &&
        isAstNode(node["openingElement"]) &&
        isAstNode(node["openingElement"]["name"]) &&
        sliceNode(content, node["openingElement"]["name"]) === "PopoverTrigger" &&
        Array.isArray(node["children"])
      ) {
        for (const child of node["children"]) {
          if (
            isAstNode(child) &&
            child.type === "JSXElement" &&
            isAstNode(child["openingElement"])
          ) {
            const trigger = child["openingElement"];
            const { tag, hasTarget } = readElement(content, trigger);
            if (!hasTarget) {
              unlisted.push(`${at(trigger)} <PopoverTrigger><${tag}>`);
            }
          }
        }
      }

      if (node.type !== "JSXOpeningElement") {
        return;
      }
      const { attributes, tag, hasTarget, hasOwnTarget, isFileInput } = readElement(content, node);
      tooltips += Number(tag === "Tooltip");

      if (hoverTriggers[path] === tag) {
        if (attributes.has("data-maroni-control")) {
          reached.push([`${at(node)} <${tag}>`, "hover"]);
        } else {
          unlisted.push(`${at(node)} <${tag}> is hovered but is not a cataloged control`);
        }
      }

      if (isFileInput) {
        fileInputs++;
        if (hasOwnTarget && !attributes.has("inert")) {
          reached.push([`${at(node)} <${tag} type="file">`, "setFiles"]);
        } else {
          unlisted.push(`${at(node)} <${tag} type="file"> is not a cataloged file input`);
        }
      }

      for (const [name, initializer] of attributes) {
        if (
          !/^on(Click|DoubleClick|Change|Input|BeforeInput|Submit|Reset|Key|Pointer|Mouse|Drag|Drop|Focus|Blur|Touch|ContextMenu|Wheel|Scroll|Copy|Cut|Paste|Composition)/.test(
            name
          )
        ) {
          continue;
        }
        handlers++;
        const source = sources.find(prefix => path.startsWith(prefix)) ?? path;
        handlersBySource[source] = (handlersBySource[source] ?? 0) + 1;
        const site = `${at(node)} <${tag} ${name}>`;
        if (/=>\s*\w+\.stopPropagation\(\)\s*}/.test(sliceNode(content, initializer))) {
          continue;
        }
        const method = handlerMethods.find(([pattern]) => pattern.test(name))?.[1];
        if (composedControls.has(tag)) {
          usedComposed.add(tag);
        }
        if (!hasTarget) {
          unlisted.push(site);
        } else if (method === undefined) {
          unlisted.push(`${site} has no maroniApi method`);
        } else {
          reached.push([site, isFileInput && method === "setValue" ? "setFiles" : method]);
        }
      }
    });
  }

  return {
    unlisted,
    reached,
    definitions,
    usedComposed,
    handlers,
    handlersBySource,
    fileInputs,
    tooltips,
  };
};

const scanImperativeInteractions = () => {
  const found = new Set<string>();
  const unlisted: string[] = [];

  for (const file of runtimeSources.flatMap(source =>
    walk(join(root, source), /^(?!setupTests|testUtils).*(?<!\.test|\.stories|\.d)\.tsx?$/)
  )) {
    const content = readFileSync(file, "utf8");
    const path = relative(root, file);

    forEachNode(parseSync(file, content).program, node => {
      const member = node.type === "CallExpression" ? node["callee"] : node["left"];
      const property =
        isAstNode(member) && isAstNode(member["property"])
          ? sliceNode(content, member["property"])
          : "";
      const callee = isAstNode(node["callee"]) ? sliceNode(content, node["callee"]) : "";
      const at = `${path}:${getLineNumber(content, node.start ?? 0)}`;
      let type: unknown;
      if (node.type === "CallExpression" && property === "addEventListener") {
        const args: unknown[] = Array.isArray(node["arguments"]) ? node["arguments"] : [];
        const argument = args[0];
        type = isAstNode(argument) && argument.type === "Literal" ? argument["value"] : undefined;
        if (typeof type !== "string") {
          unlisted.push(`${at} addEventListener with a computed event`);
        }
      } else if (
        /show(Open|Save)FilePicker$/.test(callee) ||
        (node.type === "AssignmentExpression" &&
          property === "type" &&
          isAstNode(node["right"]) &&
          node["right"]["value"] === "file")
      ) {
        unlisted.push(`${at} file picker outside JSX cannot be cataloged`);
      } else if (node.type === "AssignmentExpression" && /^on[a-z]+$/.test(property)) {
        type = property.slice(2);
      } else if (node.type === "NewExpression" && callee === "IntersectionObserver") {
        found.add(`${path} ${callee}`);
      }
      if (typeof type === "string" && userInputEvent.test(type)) {
        found.add(`${path} ${type}`);
      }
    });
  }

  return { found: [...found].toSorted(), unlisted };
};

const withoutMethod = (reached: [site: string, method: keyof MaroniUi][]) => {
  installMaroniUi(window);
  const api: unknown = Reflect.get(window, "maroniApi");
  return reached
    .filter(
      ([, method]) =>
        typeof api !== "object" || api === null || typeof Reflect.get(api, method) !== "function"
    )
    .map(([site, method]) => `${site} needs maroniApi.${method}`);
};

const renderers = scanRenderers();
const imperative = scanImperativeInteractions();

test("renderer JSX handlers have a native, semantic or explicitly cataloged control", () => {
  expect(renderers.handlers).toBeGreaterThan(0);
  expect(renderers.unlisted).toEqual([]);
});

test("every JSX handler, file input and hover trigger is reached by a maroniApi method", () => {
  expect(renderers.fileInputs).toBeGreaterThan(0);
  expect(withoutMethod(renderers.reached)).toEqual([]);
});

test("composed controls render a real control wherever they are defined", () => {
  const rendersControl = (name: string, seen: string[] = []): boolean =>
    !seen.includes(name) &&
    (uiControls.has(name) ||
      ((renderers.definitions.get(name)?.length ?? 0) > 0 &&
        renderers.definitions
          .get(name)!
          .every(
            ({ tags, hasControl }) =>
              hasControl ||
              [...tags].some(
                tag => composedControls.has(tag) && rendersControl(tag, [...seen, name])
              )
          )));

  expect([...composedControls].filter(name => !rendersControl(name))).toEqual([]);
  expect([...composedControls].filter(name => !renderers.usedComposed.has(name))).toEqual([]);
});

test("listeners and observers outside JSX are reached by maroniApi or left to the harness", () => {
  expect(imperative.unlisted).toEqual([]);
  expect(imperative.found).toEqual(Object.keys(imperativeInteractions).toSorted());
  expect(
    withoutMethod(
      Object.entries(imperativeInteractions).flatMap(([site, method]) =>
        typeof method === "string" ? [[site, method]] : []
      )
    )
  ).toEqual([]);
});

afterAll(() => {
  if (process.env["MARONI_UI_COVERAGE_REPORT"] === undefined) {
    return;
  }
  const methods = [
    ...renderers.reached,
    ...Object.entries(imperativeInteractions).filter(
      (entry): entry is [string, keyof MaroniUi] => typeof entry[1] === "string"
    ),
  ];
  const report = {
    handlers: renderers.handlers,
    handlersBySource: renderers.handlersBySource,
    fileInputs: renderers.fileInputs,
    tooltips: renderers.tooltips,
    imperative: imperative.found.length,
    composedControls: composedControls.size,
    byMethod: Object.fromEntries(
      [...new Set(methods.map(([, method]) => method))]
        .toSorted()
        .map(method => [method, methods.filter(([, used]) => used === method).length])
    ),
    notDrivable: [...renderers.unlisted, ...imperative.unlisted, ...withoutMethod(methods)],
    harnessOnly: Object.entries(imperativeInteractions).flatMap(([site, method]) =>
      typeof method === "string" ? [] : [`${site}: ${method.harness}`]
    ),
  };
  process.stdout.write(`maroniUiCoverage ${JSON.stringify(report, null, 2)}\n`);
});
