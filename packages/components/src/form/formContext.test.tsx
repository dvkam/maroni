import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { useSelector } from "@tanstack/react-form";
import { z } from "zod";

import { act, render, screen, userEvent, waitFor } from "../testUtils";
import { FormControl, FormLabel, Input } from "../ui";

import { useFieldContext } from "./contexts";
import { FormFieldError, useFieldError } from "./FormFieldError";
import { useAppForm } from "./formContext";

const contactSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  address: z.string().startsWith("tz1", "Address must start with tz1"),
});

type TextFieldProps = {
  id: string;
  label: string;
  errorTestId: string;
};

const SubscribedTextField = ({ id, label, errorTestId }: TextFieldProps) => {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, state => state.value);
  const { isVisible } = useFieldError();

  return (
    <FormControl isInvalid={isVisible}>
      <FormLabel htmlFor={id}>{label}</FormLabel>
      <Input
        id={id}
        name={field.name}
        onBlur={field.handleBlur}
        onChange={event => field.handleChange(event.target.value)}
        value={value}
      />
      <FormFieldError data-testid={errorTestId} />
    </FormControl>
  );
};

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
          {() => <SubscribedTextField errorTestId="name-error" id="contact-name" label="Name" />}
        </form.AppField>

        <form.AppField name="address">
          {() => (
            <SubscribedTextField errorTestId="address-error" id="contact-address" label="Address" />
          )}
        </form.AppField>

        <form.FormSubmitButton isDisabled={!isOuterFormValid}>Save contact</form.FormSubmitButton>
      </form.AppForm>
    </form>
  );
};

const PristineGatedForm = ({
  onValidSubmit,
}: {
  onValidSubmit: (value: { note: string }) => void;
}) => {
  const form = useAppForm({
    defaultValues: { note: "" },
    validators: {
      onChange: z.object({
        note: z.string().trim().min(1, "Note is required"),
      }),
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
        <form.AppField name="note">
          {() => <SubscribedTextField errorTestId="note-error" id="note-input" label="Note" />}
        </form.AppField>
        <form.FormSubmitButton disableWhenPristine>Continue</form.FormSubmitButton>
      </form.AppForm>
    </form>
  );
};

describe("useAppForm, FormFieldError, and FormSubmitButton", () => {
  it("keeps bip39 and MnemonicWordField out of formContext so useAppForm stays lightweight", () => {
    const formContextSource = readFileSync(resolve(__dirname, "formContext.ts"), "utf8");
    const contextsSource = readFileSync(resolve(__dirname, "contexts.ts"), "utf8");

    expect(formContextSource).not.toContain("MnemonicWordField");
    expect(formContextSource).not.toContain("bip39");
    expect(contextsSource).not.toContain("MnemonicWordField");
    expect(contextsSource).not.toContain("bip39");
  });

  it("gates submission via Zod Standard Schema and shows subscribed errors only after blur", async () => {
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

  it("disables pristine unvalidated forms when disableWhenPristine is set", async () => {
    const user = userEvent.setup();
    const onValidSubmit = vi.fn<(value: { note: string }) => void>();

    render(<PristineGatedForm onValidSubmit={onValidSubmit} />);

    const submit = screen.getByRole("button", { name: "Continue" });
    expect(submit).toBeDisabled();

    await act(async () => {
      await user.type(screen.getByLabelText("Note"), "Hello");
    });

    await waitFor(() => expect(submit).toBeEnabled());

    await act(async () => {
      await user.click(submit);
    });

    expect(onValidSubmit).toHaveBeenCalledWith({ note: "Hello" });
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
