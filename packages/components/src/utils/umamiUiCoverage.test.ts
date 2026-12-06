import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import ts from "typescript";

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
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true
    );
    const isCataloged = (node: ts.JsxOpeningLikeElement) => {
      const attributes = new Map(
        node.attributes.properties
          .filter(ts.isJsxAttribute)
          .map(attribute => [attribute.name.getText(source), attribute.initializer])
      );
      const value = (name: string) => {
        const initial = attributes.get(name);
        return initial && ts.isStringLiteral(initial) ? initial.text : undefined;
      };
      const tag = node.tagName.getText(source);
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
    const visit = (node: ts.Node) => {
      if (
        ts.isJsxElement(node) &&
        node.openingElement.tagName.getText(source) === "PopoverTrigger"
      ) {
        for (const child of node.children) {
          const trigger = ts.isJsxElement(child)
            ? child.openingElement
            : ts.isJsxSelfClosingElement(child)
              ? child
              : null;
          if (!trigger) {
            continue;
          }
          const { tag, hasTarget } = isCataloged(trigger);
          if (!hasTarget) {
            const { line } = source.getLineAndCharacterOfPosition(trigger.getStart());
            unlisted.push(`${relative(root, file)}:${line + 1} <PopoverTrigger><${tag}>`);
          }
        }
      }
      if (ts.isJsxOpeningLikeElement(node)) {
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
            !/=>\s*\w+\.stopPropagation\(\)\s*}/.test(initializer?.getText(source) ?? "")
          ) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart());
            unlisted.push(`${relative(root, file)}:${line + 1} <${tag} ${name}>`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  expect(handlers).toBeGreaterThan(0);
  expect(unlisted).toEqual([]);
});
