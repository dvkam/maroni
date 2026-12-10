import { useAppForm } from "@maroni/components";
import { Button, FormControl, FormLabel } from "@maroni/components/ui";

import { EditAccountIcon } from "../../../assets/icons";
import { FormTextInput } from "../../FormFields";
import { ModalContentWrapper } from "../ModalContentWrapper";

const DEFAULT_TITLE = "Name Your Account";

export const NameAccountDisplay = ({
  onSubmit,
  title = DEFAULT_TITLE,
  subtitle,
}: {
  onSubmit: (p: { accountName: string }) => void;
  title?: string;
  subtitle?: string;
}) => {
  const form = useAppForm({
    defaultValues: {
      accountName: "",
    },
    onSubmit: ({ value }) => {
      onSubmit(value);
    },
  });

  return (
    <ModalContentWrapper
      icon=<EditAccountIcon />
      {...(subtitle !== undefined ? { subtitle } : {})}
      title={title}
    >
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          style={{ width: "100%" }}
        >
          <form.AppField name="accountName">
            {() => (
              <FormControl>
                <FormLabel>Account name</FormLabel>
                <FormTextInput data-testid="name" placeholder="Optional" type="text" />
              </FormControl>
            )}
          </form.AppField>

          <Button width="100%" marginTop="32px" size="lg" type="submit">
            Continue
          </Button>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
