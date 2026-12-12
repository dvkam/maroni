import {
  Button,
  FormControl,
  FormLabel,
  Heading,
  Input,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import {
  TEMPLATE_NAME_MAX_LENGTH,
  batchCartTexts,
  canBeSavedAsTemplate,
  templateNameProblem,
  useAppForm,
  useDynamicModalContext,
  useFormSelector,
} from "@maroni/components";
import { type Operation } from "@maroni/core";
import { useBatchTemplates, useSaveBatchTemplate } from "@maroni/state";
import { useCustomToast } from "@maroni/utils";
import { useId, useRef } from "react";

import styles from "./BatchCart.module.css";
import { useColor } from "../../styles/useColor";
import { ModalCloseButton } from "../CloseButton";

// The keyboard of a phone would cover the dialog's note before it is read.
const focusesName = () =>
  typeof window.matchMedia !== "function" || !window.matchMedia("(pointer: coarse)").matches;

/** Saves the operations of one account's batch under a name, to load them again later. */
export const SaveTemplateModal = ({ operations }: { operations: readonly Operation[] }) => {
  const color = useColor();
  const templates = useBatchTemplates();
  const save = useSaveBatchTemplate();
  const toast = useCustomToast();
  const { onClose } = useDynamicModalContext();
  const nameRef = useRef<HTMLInputElement>(null);
  const noteId = useId();
  const problemId = useId();
  const canSave = canBeSavedAsTemplate(operations);

  const form = useAppForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => {
      const template = save(value.name, operations);
      toast({
        description: batchCartTexts.templateSaved(template.name, operations.length),
        status: "success",
      });
      onClose();
    },
    onSubmitInvalid: () => nameRef.current?.focus(),
  });
  const name = useFormSelector(form.store, state => state.values.name);
  const problem = useFormSelector(form.store, state =>
    state.submissionAttempts > 0 ? templateNameProblem(state.values.name, templates) : undefined
  );

  return (
    <ModalContent {...(canSave && focusesName() ? { initialFocus: nameRef } : {})}>
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <ModalHeader>
          <Heading size="xl">{batchCartTexts.SAVE_AS_TEMPLATE}</Heading>
          <ModalCloseButton />
        </ModalHeader>
        <ModalBody>
          {canSave ? (
            <form.Field
              name="name"
              validators={{ onChange: ({ value }) => templateNameProblem(value, templates) }}
            >
              {field => (
                <FormControl isInvalid={problem !== undefined}>
                  <FormLabel>{batchCartTexts.TEMPLATE_NAME_LABEL}</FormLabel>
                  <Input
                    ref={nameRef}
                    aria-describedby={problem === undefined ? noteId : `${problemId} ${noteId}`}
                    autoComplete="off"
                    data-1p-ignore
                    maxLength={TEMPLATE_NAME_MAX_LENGTH}
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    value={name}
                  />
                  {problem !== undefined && (
                    <Text id={problemId} className={styles["problem"]} size="sm">
                      {problem}
                    </Text>
                  )}
                </FormControl>
              )}
            </form.Field>
          ) : null}
          <Text
            id={noteId}
            marginTop={canSave ? "12px" : "0"}
            color={canSave ? "text.secondary" : color("900")}
            lineHeight="1.5"
            size="sm"
          >
            {canSave
              ? "The template keeps these recipients and amounts, encrypted with your wallet in this browser."
              : batchCartTexts.TEMPLATE_CANNOT_HOLD}
          </Text>
        </ModalBody>
        {canSave && (
          <ModalFooter>
            <Button width="full" type="submit" variant="primary">
              {batchCartTexts.SAVE_TEMPLATE}
            </Button>
          </ModalFooter>
        )}
      </form>
    </ModalContent>
  );
};
