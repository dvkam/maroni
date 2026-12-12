import { type Operation } from "@maroni/core";
import { type BatchTemplate } from "@maroni/state";

/** Long enough for "Monthly payroll, March: contractors"; a list row still shows it whole. */
export const TEMPLATE_NAME_MAX_LENGTH = 60;

/** The logic refuses an empty name with these words; the screens check first and say the same. */
export const TEMPLATE_NAME_REQUIRED = "A template needs a name.";

/**
 * Why a name cannot be given to a template, or undefined. Two templates with one name could not
 * be told apart in the list, so a name is taken once per network. `except` is the template
 * being renamed, which may keep its name.
 */
export const templateNameProblem = (
  name: string,
  templates: readonly BatchTemplate[],
  except?: string
): string | undefined => {
  const wanted = name.trim();
  if (wanted === "") {
    return TEMPLATE_NAME_REQUIRED;
  }
  const taken = templates.find(
    template =>
      template.id !== except && template.name.toLocaleLowerCase() === wanted.toLocaleLowerCase()
  );
  return taken === undefined ? undefined : `There is already a template named “${taken.name}”.`;
};

/**
 * Whether loading the operations would be refused for what they are. A template with a contract
 * call or an origination is saved without complaint and refused when loaded, so the screens
 * say so before it is saved.
 */
export const canBeSavedAsTemplate = (operations: readonly Operation[]): boolean =>
  operations.every(
    operation => operation.type !== "contract_call" && operation.type !== "contract_origination"
  );
