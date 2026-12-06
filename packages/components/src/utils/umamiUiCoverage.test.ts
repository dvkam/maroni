import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { parseSync } from "oxc-parser";

const root = resolve(__dirname, "../../../..");
const sources = ["apps/desktop/src", "apps/web/src", "packages/components/src"];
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
const composedControls = new Set([
  "AccountTile",
  "BaseBackButton",
  "BaseCloseButton",
  "ClickableCard",
  "ConfirmationModal",
  "CrossButton",
  "EmptyMessage",
  "EnterAndConfirmPassword",
  "EnterPassword",
  "IconButtonWithText",
  "LoginButton",
  "MasterPasswordModal",
  "ModalBackButton",
  "ModalCloseButton",
  "NameAccountDisplay",
  "NameAccountModal",
  "NFTCard",
  "RightHeader",
  "RoundButton",
  "Select",
  "SendButton",
  "SettingsCardWithDrawerIcon",
  "SignButton",
  "Suggestions",
  "Tag",
]);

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

const walk = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "mocks" ? [] : walk(path);
    }
    return /(?<!\.test|\.stories)\.tsx$/.test(entry.name) ? [path] : [];
  });

test("renderer JSX handlers have a native, semantic or explicitly cataloged control", () => {
  const unlisted: string[] = [];
  let handlers = 0;

  for (const file of sources.flatMap(source => walk(join(root, source)))) {
    const content = readFileSync(file, "utf8");
    const { program } = parseSync(file, content);

    const isCataloged = (opening: AstNode) => {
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
        return initial && initial.type === "Literal" && typeof initial["value"] === "string"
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
      const hasTarget =
        hasNativeTarget ||
        isUiControl ||
        composedControls.has(tag) ||
        attributes.has("data-umami-control") ||
        attributes.has("tabIndex") ||
        (role !== undefined && roleControls.has(role));
      return { attributes, tag, hasTarget };
    };

    const visit = (node: unknown) => {
      if (!isAstNode(node)) {
        return;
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
            const { tag, hasTarget } = isCataloged(trigger);
            if (!hasTarget) {
              const line = getLineNumber(content, trigger.start ?? 0);
              unlisted.push(`${relative(root, file)}:${line} <PopoverTrigger><${tag}>`);
            }
          }
        }
      }

      if (node.type === "JSXOpeningElement") {
        const { attributes, tag, hasTarget } = isCataloged(node);

        for (const [name, initializer] of attributes) {
          if (
            !/^on(Click|DoubleClick|Change|Input|BeforeInput|Submit|Reset|Key|Pointer|Mouse|Drag|Drop|Focus|Blur|Touch|ContextMenu|Wheel|Scroll|Copy|Cut|Paste|Composition)/.test(
              name
            )
          ) {
            continue;
          }
          handlers++;
          if (
            !hasTarget &&
            !/=>\s*\w+\.stopPropagation\(\)\s*}/.test(sliceNode(content, initializer))
          ) {
            const line = getLineNumber(content, node.start ?? 0);
            unlisted.push(`${relative(root, file)}:${line} <${tag} ${name}>`);
          }
        }
      }

      for (const value of Object.values(node)) {
        if (Array.isArray(value)) {
          for (const item of value) {
            visit(item);
          }
        } else if (isAstNode(value)) {
          visit(value);
        }
      }
    };

    visit(program);
  }

  expect(handlers).toBeGreaterThan(0);
  expect(unlisted).toEqual([]);
});
