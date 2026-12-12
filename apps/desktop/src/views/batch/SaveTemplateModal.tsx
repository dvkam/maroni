import {
  TEMPLATE_NAME_MAX_LENGTH,
  batchCartTexts,
  canBeSavedAsTemplate,
  templateNameProblem,
  useAppForm,
  useDynamicModalContext,
  useFormSelector,
} from "@maroni/components";
import {
  Button,
  FormControl,
  FormLabel,
  Heading,
  Input,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
  useToast,
} from "@maroni/components/ui";
import { type Operation } from "@maroni/core";
import { useBatchTemplates, useSaveBatchTemplate } from "@maroni/state";
import { useId, useRef } from "react";

import { FormErrorMessage } from "../../components/FormErrorMessage";

/** Saves the operations of one account's batch under a name, to load them again later. */
export const SaveTemplateModal = ({ operations }: { operations: readonly Operation[] }) => {
  const templates = useBatchTemplates();
  const save = useSaveBatchTemplate();
  const toast = useToast();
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
    <ModalContent {...(canSave ? { initialFocus: nameRef } : {})}>
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <ModalCloseButton />
        <ModalHeader marginBottom="10px" textAlign="center">
          <Heading>{batchCartTexts.SAVE_AS_TEMPLATE}</Heading>
        </ModalHeader>
        <ModalBody>
          {canSave && (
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
                    <FormErrorMessage id={problemId}>{problem}</FormErrorMessage>
                  )}
                </FormControl>
              )}
            </form.Field>
          )}
          <Text
            id={noteId}
            marginTop={canSave ? "12px" : "0"}
            color="text.secondary"
            lineHeight="1.5"
            size="sm"
          >
            {canSave
              ? "The template keeps these recipients and amounts, unencrypted, with your wallet on this computer."
              : batchCartTexts.TEMPLATE_CANNOT_HOLD}
          </Text>
        </ModalBody>
        {canSave && (
          <ModalFooter>
            <Button width="100%" size="lg" type="submit" variant="primary">
              {batchCartTexts.SAVE_TEMPLATE}
            </Button>
          </ModalFooter>
        )}
      </form>
    </ModalContent>
  );
};
