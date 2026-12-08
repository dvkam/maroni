import { z } from "zod";

import { act, render, screen, userEvent, waitFor } from "../testUtils";
import { FormControl, FormErrorMessage, FormLabel, Input } from "../ui";

import { getFieldErrorMessage, hasVisibleFieldError } from "./fieldErrors";
import { useAppForm } from "./formContext";

const contactSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  address: z.string().startsWith("tz1", "Address must start with tz1"),
});

type ContactFormProps = {
  isOuterFormValid?: boolean;
  onValidSubmit: (value: z.infer<typeof contactSchema>) => void;
};

const ContactForm = ({ isOuterFormValid = true, onValidSubmit }: ContactFormProps) => {
  const form = useAppForm({
    defaultValues: { name: "", address: "" },
    validators: {
      onMount: contactSchema,
      onChange: contactSchema,
    },
    onSubmit: ({ value }) => {
      onValidSubmit(value);
    },
  });

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppForm>
        <form.AppField name="name">
          {field => {
            const showError = hasVisibleFieldError(field.state.meta, form.state.submissionAttempts);
            return (
              <FormControl isInvalid={showError}>
                <FormLabel htmlFor="contact-name">Name</FormLabel>
                <Input
                  id="contact-name"
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={event => field.handleChange(event.target.value)}
                  value={field.state.value}
                />
                {showError && (
                  <FormErrorMessage data-testid="name-error">
                    {getFieldErrorMessage(field.state.meta.errors)}
                  </FormErrorMessage>
                )}
              </FormControl>
            );
          }}
        </form.AppField>

        <form.AppField name="address">
          {field => {
            const showError = hasVisibleFieldError(field.state.meta, form.state.submissionAttempts);
            return (
              <FormControl isInvalid={showError}>
                <FormLabel htmlFor="contact-address">Address</FormLabel>
                <Input
                  id="contact-address"
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={event => field.handleChange(event.target.value)}
                  value={field.state.value}
                />
                {showError && (
                  <FormErrorMessage data-testid="address-error">
                    {getFieldErrorMessage(field.state.meta.errors)}
                  </FormErrorMessage>
                )}
              </FormControl>
            );
          }}
        </form.AppField>

        <form.FormSubmitButton isDisabled={!isOuterFormValid}>Save contact</form.FormSubmitButton>
      </form.AppForm>
    </form>
  );
};

describe("useAppForm and FormSubmitButton", () => {
  it("gates submission via Zod Standard Schema and shows errors only after blur", async () => {
    const user = userEvent.setup();
    const onValidSubmit = vi.fn<(value: z.infer<typeof contactSchema>) => void>();

    render(<ContactForm onValidSubmit={onValidSubmit} />);

    const submit = screen.getByRole("button", { name: "Save contact" });
    expect(submit).toBeDisabled();
    expect(screen.queryByTestId("name-error")).not.toBeInTheDocument();
    expect(screen.queryByTestId("address-error")).not.toBeInTheDocument();

    const nameInput = screen.getByLabelText("Name");
    await act(async () => {
      await user.type(nameInput, "A");
      await user.tab();
    });

    expect(await screen.findByTestId("name-error")).toHaveTextContent(
      "Name must be at least 2 characters"
    );
    expect(submit).toBeDisabled();

    await act(async () => {
      await user.type(nameInput, "lice");
      await user.type(screen.getByLabelText("Address"), "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb");
    });

    await waitFor(() => expect(submit).toBeEnabled());
    expect(screen.queryByTestId("name-error")).not.toBeInTheDocument();

    await act(async () => {
      await user.click(submit);
    });

    expect(onValidSubmit).toHaveBeenCalledWith({
      name: "Alice",
      address: "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb",
    });
  });

  it("composes external isDisabled overrides cleanly without context shadowing", async () => {
    const user = userEvent.setup();
    const onValidSubmit = vi.fn<(value: z.infer<typeof contactSchema>) => void>();

    const { rerender } = render(
      <ContactForm isOuterFormValid={false} onValidSubmit={onValidSubmit} />
    );

    await act(async () => {
      await user.type(screen.getByLabelText("Name"), "Alice");
      await user.type(screen.getByLabelText("Address"), "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb");
    });

    const submit = screen.getByRole("button", { name: "Save contact" });
    expect(submit).toBeDisabled();

    rerender(<ContactForm isOuterFormValid onValidSubmit={onValidSubmit} />);
    await waitFor(() => expect(submit).toBeEnabled());
  });
});
