import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Icon,
  IconButton,
  Input,
  Text,
} from "@maroni/components/ui";
import {
  TEMPLATE_NAME_MAX_LENGTH,
  batchCartTexts,
  focusAfterDialog,
  templateNameProblem,
  useDynamicModalContext,
} from "@maroni/components";
import { type Account } from "@maroni/core";
import {
  type BatchTemplate,
  batchTemplatesActions,
  loadTemplateIntoBatch,
  operationsText,
  useAppDispatch,
  useBatchTemplates,
  useDeleteBatchTemplate,
  useGetBestSignerForAccount,
  useGetToken,
  useSelectedNetwork,
} from "@maroni/state";
import { networkDisplayName } from "@maroni/tezos";
import { useCustomToast } from "@maroni/utils";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import styles from "./BatchCart.module.css";
import { AlertCircleIcon, EditIcon, TrashIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { ConfirmationModal } from "../ConfirmationModal";

type TemplateAction = "load" | "rename" | "delete";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "This template could not be loaded.";

/** A template's new name, typed where its name was. Enter saves and Escape cancels. */
const RenameForm = ({
  template,
  templates,
  onDone,
}: {
  template: BatchTemplate;
  templates: readonly BatchTemplate[];
  onDone: () => void;
}) => {
  const dispatch = useAppDispatch();
  const network = useSelectedNetwork();
  const inputRef = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const [name, setName] = useState(template.name);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const problem = isSubmitted ? templateNameProblem(name, templates, template.id) : undefined;

  // The whole name is selected, so typing replaces it and an arrow key keeps it.
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onDone();
    }
  };

  return (
    <form
      className={styles["editor"]}
      aria-label={batchCartTexts.renameTemplateLabel(template.name)}
      noValidate
      onKeyDown={onKeyDown}
      onSubmit={event => {
        event.preventDefault();
        setIsSubmitted(true);
        if (templateNameProblem(name, templates, template.id) !== undefined) {
          inputRef.current?.focus();
          return;
        }
        dispatch(
          batchTemplatesActions.saveTemplate({
            template: { ...template, name: name.trim() },
            network,
          })
        );
        onDone();
      }}
    >
      <FormControl isInvalid={problem !== undefined}>
        <FormLabel>{batchCartTexts.TEMPLATE_NAME_LABEL}</FormLabel>
        <Input
          ref={inputRef}
          aria-describedby={problem === undefined ? undefined : problemId}
          autoComplete="off"
          data-1p-ignore
          maxLength={TEMPLATE_NAME_MAX_LENGTH}
          onChange={event => setName(event.target.value)}
          value={name}
        />
        {problem !== undefined && (
          <Text id={problemId} className={styles["problem"]} size="sm">
            <Icon as={AlertCircleIcon} boxSize="16px" flexShrink={0} aria-hidden="true" />
            {problem}
          </Text>
        )}
      </FormControl>
      <Flex justifyContent="flex-end" gap="8px">
        <Button height="44px" paddingX="16px" onClick={onDone} size="md" variant="ghost">
          {batchCartTexts.EDIT_CANCEL}
        </Button>
        <Button height="44px" paddingX="20px" size="md" type="submit" variant="primary">
          {batchCartTexts.EDIT_SAVE}
        </Button>
      </Flex>
    </form>
  );
};

/**
 * The templates saved on the selected network. Loading one adds its operations to the batch of
 * `account`, the account the app has selected.
 */
export const BatchTemplates = ({ account }: { account: Account }) => {
  const color = useColor();
  const headingId = useId();
  const templates = useBatchTemplates();
  const network = useSelectedNetwork();
  const dispatch = useAppDispatch();
  const remove = useDeleteBatchTemplate();
  const getSigner = useGetBestSignerForAccount();
  const getToken = useGetToken();
  const toast = useCustomToast();
  const { openWith } = useDynamicModalContext();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ id: string; message: string } | null>(null);

  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Where focus goes once the rows have re-rendered: a button of the template with `id`, or,
  // when no template is left to take it, the drawer's first button, as when a batch goes.
  const focusTarget = useRef<{ id: string | undefined; action: TemplateAction } | null>(null);
  useEffect(() => {
    const target = focusTarget.current;
    if (target === null) {
      return;
    }
    focusTarget.current = null;
    const find = () => {
      const row = [...(listRef.current?.children ?? [])].find(
        item => target.id !== undefined && item.getAttribute("data-template") === target.id
      );
      return (
        row?.querySelector<HTMLButtonElement>(`[data-template-action="${target.action}"]`) ??
        sectionRef.current
          ?.closest('[role="dialog"]')
          ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      );
    };
    // A deletion is confirmed in a dialog, which is still closing; focus waits for it.
    if (target.action === "delete") {
      focusAfterDialog(find);
    } else {
      find()?.focus();
    }
  });

  const onLoad = (template: BatchTemplate) => {
    try {
      // The thunk, not its hook: the hook sits in the module of `useBatches`, which the header's
      // cart button loads with the signed-in app, and using it here would load the thunk's
      // Taquito-backed checks with that app instead of with the cart.
      dispatch(
        loadTemplateIntoBatch({
          id: template.id,
          sender: account,
          signer: getSigner(account),
          network,
          getToken,
        })
      );
      setRefusal(null);
      toast({
        description: batchCartTexts.templateLoaded(
          template.name,
          template.operations.length,
          account.label
        ),
        status: "success",
      });
    } catch (error) {
      setRefusal({ id: template.id, message: errorMessage(error) });
    }
  };

  const confirmDelete = (template: BatchTemplate, index: number) =>
    openWith(
      <ConfirmationModal
        buttonLabel={batchCartTexts.DELETE_TEMPLATE}
        description={batchCartTexts.deleteTemplateQuestion(template.name)}
        onSubmit={() => {
          // The next template takes its place; after the last one, the one before it.
          const next = templates[index + 1] ?? templates[index - 1];
          focusTarget.current = { id: next?.id, action: "delete" };
          remove(template.id);
        }}
        title={batchCartTexts.DELETE_TEMPLATE}
      />
    );

  return (
    <Box
      ref={sectionRef}
      as="section"
      marginTop="40px"
      aria-labelledby={headingId}
      data-testid="batch-templates"
    >
      <Heading color={color("900")} id={headingId} size="lg">
        {batchCartTexts.TEMPLATES_TITLE}
      </Heading>
      {templates.length === 0 ? (
        <Text marginTop="4px" color="text.secondary" lineHeight="1.5" size="sm">
          {batchCartTexts.noTemplates(networkDisplayName(network))}
        </Text>
      ) : (
        <>
          <Text marginTop="4px" color="text.secondary" lineHeight="1.5" size="sm">
            {batchCartTexts.templatesIntro(networkDisplayName(network), account.label)}
          </Text>
          <ul ref={listRef} className={styles["list"]}>
            {templates.map((template, index) => (
              <li
                key={template.id}
                className={styles["row"]}
                data-template={template.id}
                data-testid="batch-template"
              >
                {renaming === template.id ? (
                  <RenameForm
                    onDone={() => {
                      focusTarget.current = { id: template.id, action: "rename" };
                      setRenaming(null);
                    }}
                    template={template}
                    templates={templates}
                  />
                ) : (
                  <>
                    <Box minWidth="0">
                      <Text
                        className={styles["description"]}
                        color={color("900")}
                        fontWeight="600"
                        size="md"
                      >
                        {template.name}
                      </Text>
                      <Text className={styles["numbers"]} color="text.secondary" size="sm">
                        {operationsText(template.operations.length)}
                      </Text>
                    </Box>
                    <Flex alignItems="center" justifyContent="flex-end" gap="4px">
                      <Button
                        height="44px"
                        paddingX="16px"
                        aria-label={batchCartTexts.loadTemplateLabel(template.name)}
                        data-template-action="load"
                        onClick={() => onLoad(template)}
                        size="md"
                        variant="tertiary"
                      >
                        {batchCartTexts.LOAD_TEMPLATE}
                      </Button>
                      <IconButton
                        width="44px"
                        minWidth="44px"
                        height="44px"
                        padding="0"
                        color={color("700")}
                        aria-label={batchCartTexts.renameTemplateLabel(template.name)}
                        data-template-action="rename"
                        icon=<Icon as={EditIcon} boxSize="18px" />
                        isRound
                        onClick={() => {
                          setRefusal(null);
                          setRenaming(template.id);
                        }}
                        variant="ghost"
                      />
                      <IconButton
                        width="44px"
                        minWidth="44px"
                        height="44px"
                        padding="0"
                        color={color("700")}
                        aria-label={batchCartTexts.deleteTemplateLabel(template.name)}
                        data-template-action="delete"
                        icon=<Icon as={TrashIcon} boxSize="20px" />
                        isRound
                        onClick={() => confirmDelete(template, index)}
                        variant="ghost"
                      />
                    </Flex>
                  </>
                )}
                <div aria-live="polite">
                  {refusal?.id === template.id && (
                    <Text className={styles["problem"]} size="sm">
                      <Icon as={AlertCircleIcon} boxSize="16px" flexShrink={0} aria-hidden="true" />
                      {refusal.message}
                    </Text>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Box>
  );
};
