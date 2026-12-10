import {
  FormLabel,
  Heading,
  Input,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  VStack,
} from "@maroni/components/ui";
import { useAppForm, useDynamicModalContext } from "@maroni/components";
import { type Account } from "@maroni/core";
import { renameAccount, useAppDispatch, useValidateName } from "@maroni/state";
import { useCustomToast } from "@maroni/utils";

import { EditIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";
import { FormFieldControl } from "../form/FormFieldControl";

type RenameAccountPageProps = {
  account: Account;
};

export const RenameAccountPage = ({ account }: RenameAccountPageProps) => {
  const dispatch = useAppDispatch();
  const color = useColor();
  const toast = useCustomToast();
  const { goBack } = useDynamicModalContext();
  const validateName = useValidateName(account.label);

  const form = useAppForm({
    defaultValues: { name: account.label },
    onSubmit: ({ value }) => {
      dispatch(renameAccount(account, value.name.trim()));
      form.reset();
      goBack();
      toast({
        description: "Account name successfully updated",
        status: "success",
      });
    },
  });

  const validateAccountName = ({ value }: { value: string }) => {
    if (!value) {
      return "Name is required";
    }
    const result = validateName(value);
    return typeof result === "string" ? result : undefined;
  };

  return (
    <ModalContent>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalHeader>
            <VStack gap="18px">
              <EditIcon width="22px" color={color("400")} />
              <Heading size="xl">Edit name</Heading>
            </VStack>
          </ModalHeader>
          <ModalBackButton />
          <ModalCloseButton />
          <ModalBody>
            <FormFieldControl errorTestId="name-error" name="name">
              <FormLabel size="lg">Account name</FormLabel>
              <form.Field
                name="name"
                validators={{
                  onMount: validateAccountName,
                  onChange: validateAccountName,
                }}
              >
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="Enter contact's name"
                    type="text"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
          </ModalBody>

          <ModalFooter>
            <form.FormSubmitButton width="full" variant="primary">
              Update
            </form.FormSubmitButton>
          </ModalFooter>
        </form>
      </form.AppForm>
    </ModalContent>
  );
};
